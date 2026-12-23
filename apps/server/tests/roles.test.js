import { afterEach, describe, expect, it } from 'vitest';
import { startServer, wait } from './helpers.js';

// A tiny facility: the Explorer starts next to the card, a locked electronic door leads east,
// a plain door leads south, and the east room holds a hazard and a camera.
const map = {
  id: 'forgotten-laboratory', name: 'Test lab', version: 1,
  tiles: ['###########', '#....#....#', '#.........#', '#....#....#', '##.########', '#....######', '#....######', '###########'],
  spawn: { x: 1, y: 2 },
  rooms: [{ id: 'west', name: 'West room', x: 1, y: 1, w: 4, h: 3 }, { id: 'east', name: 'East room', x: 6, y: 1, w: 4, h: 3 }, { id: 'south', name: 'South room', x: 1, y: 5, w: 4, h: 2 }],
  doors: [{ id: 'door-security', x: 5, y: 2, state: 'LOCKED', electronic: true }, { id: 'door-south', x: 2, y: 4, state: 'CLOSED', electronic: false }],
  objects: [{ id: 'access-card', type: 'ACCESS_CARD', x: 2, y: 1 }, { id: 'hazard-1', type: 'HAZARD', x: 8, y: 1 }],
  cameras: [{ id: 'cam-01', name: 'East room', x: 9, y: 3, radius: 5 }],
};

let app;
afterEach(async () => app?.close());

async function started(names) {
  const { a, b } = await app.readyPair(names);
  await a.send('game:start');
  for (const p of [a, b]) await resume(p);
  return { ex: a, op: b };
}
async function resume(p) {
  const { matchId } = await p.waitFor('game:started');
  await p.send('session:resume', { matchId });
  return p.waitFor('session:restored');
}
async function setup() {
  app = await startServer({ maps: { 'forgotten-laboratory': map } });
  return started();
}
let sequence = 0;
async function walk(p, x, y, count) {
  for (let i = 0; i < count; i += 1) {
    p.socket.emit('player:input', { sequence: (sequence += 1), direction: { x, y }, sprint: false });
    await wait(55);
  }
}
const use = (p, objectId) => p.send('interaction:request', { objectId });

describe('access card and security door', () => {
  it('two players: request, refusal without the card, pickup, unlock, open', async () => {
    const { ex, op } = await setup();
    await walk(ex, 1, 0, 16); // up to the locked door
    expect((await ex.send('door:unlock-request', { doorId: 'door-security' })).ok).toBe(true);
    expect(await op.waitFor('door:unlock-request')).toEqual({ doorId: 'door-security' });
    expect((await op.send('door:unlock', { doorId: 'door-security' })).error.code).toBe('CARD_REQUIRED');
    expect((await use(ex, 'access-card')).error.code).toBe('OUT_OF_RANGE'); // too far now
    await walk(ex, -1, 0, 11);
    expect((await use(ex, 'access-card')).ok).toBe(true);
    expect((await ex.waitFor('player:state', (s) => s.inventory.includes('access-card'))).visibleObjects.map((o) => o.id)).not.toContain('access-card');
    expect((await use(ex, 'access-card')).ok).toBe(false); // only once
    expect((await op.send('door:unlock', { doorId: 'door-security' })).ok).toBe(true);
    expect(await op.waitFor('door:updated')).toEqual({ doorId: 'door-security', state: 'CLOSED' });
    expect((await op.waitFor('facility:updated', (f) => f.doors.find((d) => d.id === 'door-security').state === 'CLOSED')).power).toBe(true);
    await walk(ex, 1, 0, 14);
    expect((await use(ex, 'door-security')).ok).toBe(true);
    await walk(ex, 1, 0, 10);
    expect((await ex.waitFor('player:state', (s) => s.roomId === 'east')).discoveredRooms.map((r) => r.id)).toEqual(['west', 'east']);
  }, 15000);

  it('checks role, data, range and what the Explorer has seen', async () => {
    const { ex, op } = await setup();
    expect((await op.send('door:unlock-request', { doorId: 'door-security' })).error.code).toBe('FORBIDDEN_ROLE');
    expect((await ex.send('door:unlock', { doorId: 'door-security' })).error.code).toBe('FORBIDDEN_ROLE');
    expect((await op.send('interaction:request', { objectId: 'access-card' })).error.code).toBe('FORBIDDEN_ROLE');
    expect((await ex.send('camera:request', { cameraId: 'cam-01' })).error.code).toBe('FORBIDDEN_ROLE');
    expect((await ex.send('door:unlock-request', { doorId: 'door-security', extra: 1 })).error.code).toBe('INVALID_PAYLOAD');
    expect((await ex.send('door:unlock-request', { doorId: 'nope' })).error.code).toBe('OUT_OF_RANGE');
    expect((await ex.send('door:unlock-request', { doorId: 'door-south' })).error.code).toBe('INVALID_PAYLOAD');
    expect((await use(ex, 'hazard-1')).error.code).toBe('OUT_OF_RANGE'); // unseen: same answer as unknown
    expect((await op.send('door:unlock', { doorId: 'door-south' })).error.code).toBe('INVALID_PAYLOAD');
    const outsider = await app.player('outsider');
    expect((await outsider.send('door:unlock', { doorId: 'door-security' })).error.code).toBe('MATCH_NOT_RUNNING');
  });

  it('a request reaches only the Operator of the same room', async () => {
    const first = await setup();
    const second = await started(['host2', 'guest2']);
    await walk(first.ex, 1, 0, 2); // face the door: the flashlight beam only shows what the Explorer faces
    await first.ex.send('door:unlock-request', { doorId: 'door-security' });
    await first.op.waitFor('door:unlock-request');
    await wait(100);
    expect(second.op.last('door:unlock-request')).toBeUndefined();
  }, 15000); // two matches start one after the other, which is slow on a busy computer
});

describe('what each role sees', () => {
  it('hides items and hazards from the Operator map and shows them only through a camera', async () => {
    const { op } = await setup();
    const snapshot = JSON.stringify(op.last('session:restored'));
    expect(snapshot).not.toContain('access-card');
    expect(snapshot).not.toContain('hazard');
    expect(snapshot).not.toContain('exploredTiles');
    await op.send('camera:request', { cameraId: 'cam-01' });
    const feed = await op.waitFor('camera:feed');
    expect(feed.entities.map((e) => e.id)).toContain('hazard-1');
    expect(feed.entities.map((e) => e.id)).not.toContain('access-card'); // behind a wall
    expect((await op.send('camera:request', { cameraId: 'cam-99' })).error.code).toBe('INVALID_PAYLOAD');
  });

  it('keeps explored tiles and rooms through a reconnect, sends nothing unexplored, and hides unseen door changes', async () => {
    const { ex, op } = await setup();
    await use(ex, 'access-card');
    await walk(ex, 1, 0, 5);
    await walk(ex, 0, 1, 5);
    await use(ex, 'door-south');
    await walk(ex, 0, 1, 11);
    await use(ex, 'door-south'); // closed behind them, so the security door is out of sight
    await wait(100);
    ex.clear();
    await op.send('door:unlock', { doorId: 'door-security' });
    await wait(150);
    expect(ex.last('door:updated')).toBeUndefined();

    ex.socket.close();
    await wait(100);
    ex.clear();
    await ex.open();
    const restored = await resume(ex);
    expect(restored.discoveredRooms.map((r) => r.id)).toEqual(['west', 'south']);
    const known = new Map(restored.exploredTiles.map((t) => [`${t.x},${t.y}`, t.type]));
    expect(known.get('5,2')).toBe('DOOR_LOCKED'); // as last seen, not the new state
    expect(known.has('8,1')).toBe(false);
    expect(restored.visibleTiles.length).toBeLessThan(restored.exploredTiles.length);
    expect(restored.inventory).toEqual(['access-card']);
  }, 15000);
});
