import { TICK_SECONDS, movePlayer, spawnPosition } from '@signal-lost/game-core';
import { FACILITIES } from '../src/game/maps/index.js';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, wait } from './helpers.js';

const map = FACILITIES['forgotten-laboratory'];
let app;
afterEach(async () => app?.close());

const west = { direction: { x: -1, y: 0 }, sprint: false };
const east = { direction: { x: 1, y: 0 }, sprint: false };

// Starts a match like the real client does: on game:started each player asks for a snapshot.
async function started(options) {
  app = await startServer(options);
  const { a, b } = await app.readyPair();
  expect((await a.send('game:start')).ok).toBe(true);
  for (const p of [a, b]) {
    const { matchId } = await p.waitFor('game:started');
    expect((await p.send('session:resume', { matchId })).ok).toBe(true);
    await p.waitFor('session:restored');
  }
  const [ex, op] = a.last('game:started').role === 'EXPLORER' ? [a, b] : [b, a];
  return { a, b, ex, op };
}
const input = (p, sequence, move = east) => p.socket.emit('player:input', { sequence, ...move });
// Sends one input per tick, like the real client. (The server queues at most 8.)
async function walk(p, move, count) {
  for (let sequence = 1; sequence <= count; sequence += 1) {
    input(p, sequence, move);
    await wait(50);
  }
}

describe('starting a match', () => {
  it('only the host can start, only when both are ready, and each player gets their role', async () => {
    app = await startServer();
    const [a, b] = [await app.player('host'), await app.player('guest')];
    const { data: room } = await a.send('room:create', { preferredRole: 'EXPLORER' });
    await b.send('room:join', { code: room.code });
    expect((await a.send('game:start')).error.code).toBe('NOT_READY');
    await a.send('player:ready', { ready: true });
    await b.send('player:ready', { ready: true });
    expect((await b.send('game:start')).error.code).toBe('FORBIDDEN');
    expect((await a.send('game:start')).ok).toBe(true);
    expect((await a.waitFor('game:started')).role).toBe('EXPLORER');
    expect((await b.waitFor('game:started')).role).toBe('OPERATOR');
    const match = app.store.matches[0];
    expect(match.status).toBe('RUNNING');
    expect(app.store.rooms.get(match.roomId).status).toBe('STARTED');
    expect(match.events[0].eventType).toBe('MATCH_STARTED');
  });

  it('refuses to start twice and keeps players out of other rooms while a match runs', async () => {
    const { a, b } = await started();
    expect((await a.send('game:start')).ok).toBe(false);
    expect((await a.send('room:create')).error.code).toBe('ALREADY_IN_MATCH');
    expect((await b.send('room:join', { code: 'ZZZZZZ' })).error.code).toBe('ALREADY_IN_MATCH');
  });
});

describe('what each role is told', () => {
  it('the Explorer gets only what they can see, the Operator gets the layout', async () => {
    const { ex, op } = await started();
    const snapshot = ex.last('session:restored');
    expect(snapshot.role).toBe('EXPLORER');
    expect(snapshot).not.toHaveProperty('map');
    expect(snapshot).not.toHaveProperty('tiles');
    const seen = new Set(snapshot.visibleObjects.map((o) => o.id));
    expect(seen.has('access-card')).toBe(false); // far away and behind walls
    expect(snapshot.visibleTiles.length).toBeGreaterThan(0);
    expect(JSON.stringify(snapshot)).not.toContain('access-card');
    expect(JSON.stringify(snapshot)).not.toContain('generator');

    const overview = op.last('session:restored');
    expect(overview.role).toBe('OPERATOR');
    expect(overview.map.tiles).toHaveLength(map.tiles.length);
    expect(overview.explorer.position).toEqual(snapshot.position);
    expect(overview).not.toHaveProperty('visibleTiles');
  });
});

describe('movement', () => {
  it('the server moves the Explorer exactly like the shared game rules, and tells both players', async () => {
    const { ex, op } = await started();
    let expected = spawnPosition(map);
    const doors = Object.fromEntries(map.doors.map((d) => [d.id, d.state]));
    for (let sequence = 1; sequence <= 8; sequence += 1) {
      input(ex, sequence);
      expected = movePlayer({ map, doorStates: doors, position: expected, ...east }).position;
    }
    const state = await ex.waitFor('player:state', (s) => s.sequence === 8);
    expect(state.position.x).toBeCloseTo(expected.x, 3);
    expect(state.position.y).toBeCloseTo(expected.y, 3);
    const seenByOperator = await op.waitFor('player:state', (s) => s.explorer?.position.x === state.position.x);
    expect(seenByOperator.explorer.roomId).toBe('corridor-west');
  });

  it('walls stop the Explorer', async () => {
    const { ex } = await started();
    await walk(ex, west, 14);
    const state = await ex.waitFor('player:state', (s) => s.sequence === 14);
    expect(state.position.x).toBeCloseTo(1.3, 2); // flush against the wall at x = 1
  });

  it('closed doors stop the Explorer too', async () => {
    const { ex } = await started();
    await walk(ex, { direction: { x: 1, y: 0 }, sprint: true }, 62);
    const state = await ex.waitFor('player:state', (s) => s.sequence === 62);
    expect(state.position.x).toBeCloseTo(18.7, 1); // door-security is locked at x = 19
  }, 15000);

  it('ignores fake positions, repeated or old sequences and the Operator', async () => {
    const { ex, op } = await started();
    ex.socket.emit('player:input', { sequence: 1, ...east, position: { x: 30, y: 11 } }); // extra field: rejected
    ex.socket.emit('player:input', { sequence: 2, direction: { x: 5, y: 0 }, sprint: false }); // bad direction
    ex.socket.emit('player:input', { sequence: -1, ...east });
    input(op, 1);
    await wait(250);
    expect(ex.events.filter((e) => e.event === 'player:state')).toHaveLength(0);

    input(ex, 5);
    input(ex, 5); // repeated
    input(ex, 3); // older
    const state = await ex.waitFor('player:state', (s) => s.sequence === 5);
    await wait(250);
    expect(ex.events.filter((e) => e.event === 'player:state')).toHaveLength(1);
    expect(state.position.x).toBeCloseTo(spawnPosition(map).x + 4 * TICK_SECONDS, 3);
  });

  it('a flood of inputs cannot make the Explorer faster than the tick rate', async () => {
    const { ex } = await started();
    const startedAt = performance.now();
    for (let sequence = 1; sequence <= 200; sequence += 1) input(ex, sequence, { direction: { x: 1, y: 0 }, sprint: true });
    await wait(600);
    const seconds = (performance.now() - startedAt) / 1000;
    const last = ex.last('player:state');
    const walked = last.position.x - spawnPosition(map).x;
    expect(walked).toBeLessThanOrEqual(6 * (seconds + 0.1)); // sprint speed, one input per tick
    expect(last.sequence).toBeLessThan(40);
  });

  it('the flashlight changes how far the Explorer sees', async () => {
    const { ex } = await started();
    const before = ex.last('session:restored').visibleTiles.length;
    expect((await ex.send('player:flashlight', { on: false })).ok).toBe(true);
    const dark = await ex.waitFor('player:state', (s) => s.flashlight === false);
    expect(dark.visibleTiles.length).toBeLessThan(before);
  });

  it('the Operator cannot use the flashlight', async () => {
    const { op } = await started();
    expect((await op.send('player:flashlight', { on: false })).error.code).toBe('FORBIDDEN_ROLE');
  });
});

describe('disconnects', () => {
  it('pauses, lets the player come back with the same position, then carries on', async () => {
    const { ex, op } = await started({ graceMs: 5000 });
    for (let sequence = 1; sequence <= 6; sequence += 1) input(ex, sequence);
    const before = await ex.waitFor('player:state', (s) => s.sequence === 6);

    ex.socket.close();
    const paused = await op.waitFor('room:updated', (r) => r.players.some((p) => !p.connected));
    expect(paused.status).toBe('STARTED');

    ex.clear();
    await ex.open();
    expect((await ex.waitFor('game:started')).role).toBe('EXPLORER');
    expect((await ex.send('session:resume', { matchId: ex.last('game:started').matchId })).ok).toBe(true);
    const back = await ex.waitFor('session:restored', (s) => s.sequence === 6);
    expect(back.position).toEqual(before.position);
    await op.waitFor('room:updated', (r) => r.players.every((p) => p.connected));

    input(ex, 7);
    const moved = await ex.waitFor('player:state', (s) => s.sequence === 7);
    expect(moved.position.x).toBeGreaterThan(before.position.x);
  });

  it('does not move anyone while a player is away', async () => {
    const { ex, op } = await started({ graceMs: 5000 });
    op.socket.close();
    await ex.waitFor('room:updated', (r) => r.players.some((p) => !p.connected));
    input(ex, 1);
    await wait(250);
    expect(ex.events.filter((e) => e.event === 'player:state')).toHaveLength(0);
  });

  it('ends the match as abandoned when the player does not return in time', async () => {
    const { ex, op } = await started({ graceMs: 200 });
    ex.socket.close();
    const ended = await op.waitFor('game:ended');
    expect(ended.outcome).toBe('ABANDONED');
    expect(app.store.matches[0].status).toBe('ABANDONED');
    expect(app.store.rooms.get(app.store.matches[0].roomId).status).toBe('COMPLETED');
    expect(app.sessions.stats().matches).toBe(0);
    expect((await op.send('room:create')).ok).toBe(true); // free to play again
  });

  it('leaving ends the match for both players', async () => {
    const { ex, op } = await started();
    expect((await op.send('room:leave')).ok).toBe(true);
    expect((await ex.waitFor('game:ended')).outcome).toBe('ABANDONED');
    expect(app.store.matches[0].events.map((e) => e.eventType)).toContain('MATCH_ABANDONED');
  });

  it('a second tab takes over: inputs from the old tab no longer count', async () => {
    const { ex } = await started();
    const oldSocket = ex.socket;
    ex.clear();
    await ex.open();
    await ex.send('session:resume', { matchId: ex.last('game:started').matchId });
    await ex.waitFor('session:restored');
    ex.clear();
    oldSocket.emit('player:input', { sequence: 1, ...east });
    await wait(200);
    expect(ex.events.filter((e) => e.event === 'player:state')).toHaveLength(0);
  });

  it('resuming the wrong match is refused', async () => {
    const { ex } = await started();
    expect((await ex.send('session:resume', { matchId: 'nope' })).error.code).toBe('MATCH_NOT_RUNNING');
  });
});

describe('server restart', () => {
  it('closes matches that were running when the server stopped', async () => {
    await started();
    expect(await app.sessions.recover()).toBe(1);
    expect(app.store.matches[0].status).toBe('ABANDONED');
  });
});
