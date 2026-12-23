// The mission through the real server: two sockets, a real loop and the in-memory store.
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, wait } from './helpers.js';

// West room with the card and a sample, a locked electronic door, an east room with the keycard, two samples, two terminals
// and the generator, a second locked door, and the extraction bay with a hazard. The Explorer walks along the top row
// in the east room, so every item is within reach, and away from the hazard.
const row = (middle) => `#${middle}#`;
const tiles = [
  '#'.repeat(18),
  row('....#......#....'),
  row('................'), // the two doors are in this row, at x = 5 and x = 12
  row('....#......#....'),
  '#'.repeat(18),
];
const base = {
  id: 'forgotten-laboratory', name: 'Mission test lab', version: 1, tiles,
  spawn: { x: 1, y: 2 },
  rooms: [
    { id: 'west', name: 'West room', x: 1, y: 1, w: 4, h: 3 },
    { id: 'east', name: 'East room', x: 6, y: 1, w: 6, h: 3 },
    { id: 'bay', name: 'Extraction bay', x: 13, y: 1, w: 4, h: 3 },
  ],
  doors: [
    { id: 'door-security', x: 5, y: 2, state: 'LOCKED', electronic: true, requires: 'access-card' },
    { id: 'door-extraction', x: 12, y: 2, state: 'LOCKED', electronic: true, requires: 'access-card-2' },
  ],
  objects: [
    { id: 'access-card', type: 'ACCESS_CARD', x: 2, y: 1 }, { id: 'research-data-2', type: 'RESEARCH_DATA', x: 3, y: 1 },
    { id: 'battery-1', type: 'BATTERY', x: 3, y: 3 }, { id: 'battery-2', type: 'BATTERY', x: 14, y: 3 },
    { id: 'access-card-2', type: 'ACCESS_CARD', x: 6, y: 1 }, { id: 'research-data-1', type: 'RESEARCH_DATA', x: 7, y: 1 },
    { id: 'terminal-1', type: 'TERMINAL', x: 8, y: 1 }, { id: 'terminal-2', type: 'TERMINAL', x: 9, y: 1 },
    { id: 'generator', type: 'GENERATOR', x: 10, y: 1 }, { id: 'research-data-3', type: 'RESEARCH_DATA', x: 11, y: 1 },
    { id: 'hazard-1', type: 'HAZARD', x: 16, y: 3 }, { id: 'extraction', type: 'EXTRACTION', x: 15, y: 1 },
  ],
  cameras: [{ id: 'cam-01', name: 'East room', x: 11, y: 2, radius: 5 }],
};

let app;
afterEach(async () => app?.close());

async function begin(options = {}, map = base) {
  app = await startServer({ maps: { 'forgotten-laboratory': map }, ...options });
  const { a, b } = await app.readyPair();
  await a.send('game:start');
  let matchId;
  for (const p of [a, b]) {
    ({ matchId } = await p.waitFor('game:started'));
    await p.send('session:resume', { matchId });
    await p.waitFor('session:restored');
  }
  return { ex: a, op: b, matchId };
}

let sequence = 0;
const latest = (p) => p.events.findLast((e) => e.event === 'player:state' || e.event === 'session:restored')?.payload;
async function walkUntil(p, x, y, done) {
  for (let i = 0; i < 120; i += 1) {
    if (done(latest(p))) return;
    p.socket.emit('player:input', { sequence: (sequence += 1), direction: { x, y }, sprint: false });
    await wait(55);
  }
  throw new Error('The Explorer did not get there.');
}
const use = (p, objectId) => p.send('interaction:request', { objectId });
const objectives = (p) => Object.fromEntries(p.events.filter((e) => e.event === 'objective:updated').map((e) => [e.payload.key, e.payload.status]));
const objective = (p, key) => p.events.findLast((e) => e.event === 'objective:updated' && e.payload.key === key)?.payload;
async function until(test, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (test()) return;
    await wait(10);
  }
  throw new Error('Timed out waiting for the condition.');
}
const api = (path, player) => fetch(`${app.url}/api/results${path}`, { headers: player ? { cookie: player.cookie } : {} }).then(async (r) => ({ status: r.status, body: await r.json() }));

describe('a full mission', () => {
  it('power failure and lockdown, generator, two logs with approvals, two keycards, samples, reconnects, extraction, score and saved result', async () => {
    const { ex, op, matchId } = await begin();

    // The mission starts with the countdown running, no lockdown, and the objectives as planned.
    expect(await ex.waitFor('mission:timer')).toMatchObject({ paused: false, lockdownMs: null });
    expect((await op.waitFor('mission:timer')).remainingMs).toBeGreaterThan(1190000);
    for (const p of [ex, op]) {
      await until(() => Object.keys(objectives(p)).length === 4);
      expect(objectives(p)).toEqual({ GENERATOR: 'LOCKED', TERMINALS: 'LOCKED', RESEARCH_DATA: 'AVAILABLE', EXTRACTION: 'LOCKED' });
      expect(objective(p, 'TERMINALS')).toEqual({ key: 'TERMINALS', status: 'LOCKED', done: 0, total: 2 });
      expect(objective(p, 'RESEARCH_DATA')).toEqual({ key: 'RESEARCH_DATA', status: 'AVAILABLE', done: 0, total: 3 });
      expect(objective(p, 'GENERATOR')).toEqual({ key: 'GENERATOR', status: 'LOCKED' }); // not counted: no counts
      expect(p.last('facility:alarm')).toEqual({ active: false });
    }
    expect(op.last('facility:updated')).toMatchObject({ power: true, alarm: false });

    // The first card, a sample in the west room, then the security door.
    expect((await use(ex, 'access-card')).ok).toBe(true);
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 3.6);
    expect((await use(ex, 'research-data-2')).ok).toBe(true);
    expect(await ex.waitFor('interaction:result', (r) => r.result === 'COLLECTED')).toEqual({ objectId: 'research-data-2', result: 'COLLECTED' });
    await until(() => objective(op, 'RESEARCH_DATA')?.done === 1);
    expect(objective(op, 'RESEARCH_DATA')).toEqual({ key: 'RESEARCH_DATA', status: 'IN_PROGRESS', done: 1, total: 3 });
    expect((await ex.send('door:unlock-request', { doorId: 'door-security' })).ok).toBe(true);
    await op.waitFor('door:unlock-request');
    expect((await op.send('door:unlock', { doorId: 'door-security' })).ok).toBe(true);
    await op.waitFor('door:updated');
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 4.1);
    expect((await use(ex, 'door-security')).ok).toBe(true);
    expect(latest(ex).signal).toBe('NORMAL');

    // Passing the door: power fails for everyone, the lockdown starts, and the second door cannot be unlocked without power.
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 6.3);
    expect(await ex.waitFor('facility:alarm', (a) => a.active)).toEqual({ active: true });
    expect(await op.waitFor('facility:alarm', (a) => a.active)).toEqual({ active: true });
    await until(() => objectives(ex).GENERATOR === 'AVAILABLE' && objectives(op).GENERATOR === 'AVAILABLE');
    await ex.waitFor('player:state', (s) => s.signal === 'WEAK');
    const lockdown = await ex.waitFor('mission:timer', (t) => t.lockdownMs !== null);
    expect(lockdown.lockdownMs).toBeGreaterThan(230000);
    expect(lockdown.lockdownMs).toBeLessThanOrEqual(240000);
    expect((await op.waitFor('mission:timer', (t) => t.lockdownMs !== null)).lockdownMs).toBeLessThanOrEqual(240000);
    const dark = await op.waitFor('facility:updated', (f) => !f.power);
    expect(dark).toMatchObject({ power: false, alarm: true });
    expect(dark.cameras.every((c) => !c.online)).toBe(true);
    await op.send('camera:request', { cameraId: 'cam-01' });
    expect(await op.waitFor('camera:feed', (f) => f.tiles.length === 0)).toEqual({ cameraId: 'cam-01', tiles: [], entities: [] }); // an empty picture, nothing about the room
    expect((await op.send('door:unlock', { doorId: 'door-extraction' })).error.code).toBe('DOOR_POWER_REQUIRED');
    expect(app.store.matches[0].events.map((e) => e.eventType)).toContain('POWER_FAILED');

    // Up to the top row: the extraction keycard and a sample are right here.
    await walkUntil(ex, 0, -1, (s) => s.position.y <= 1.6);
    expect((await use(ex, 'access-card-2')).ok).toBe(true);
    expect((await use(ex, 'research-data-1')).ok).toBe(true);
    await until(() => objective(op, 'RESEARCH_DATA')?.done === 2);
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 9.0);

    // The terminals are dead while the power is out.
    expect((await use(ex, 'terminal-1')).ok).toBe(true);
    expect(await ex.waitFor('interaction:result', (r) => r.objectId === 'terminal-1' && r.result === 'LOCKED')).toBeTruthy();
    expect(op.events.some((e) => e.event === 'terminal:request')).toBe(false);

    // Hold, let go, start again from zero.
    expect((await use(ex, 'generator')).ok).toBe(true);
    expect(await ex.waitFor('interaction:result', (r) => r.result === 'STARTED' && r.progress === 0)).toMatchObject({ objectId: 'generator' });
    await until(() => objectives(ex).GENERATOR === 'IN_PROGRESS');
    await wait(700);
    expect((await ex.send('interaction:cancel')).ok).toBe(true);
    expect(await ex.waitFor('interaction:result', (r) => r.result === 'CANCELLED')).toEqual({ objectId: 'generator', result: 'CANCELLED' });
    await until(() => objectives(ex).GENERATOR === 'AVAILABLE' && objectives(op).GENERATOR === 'AVAILABLE');
    expect(ex.events.filter((e) => e.event === 'interaction:result' && e.payload.progress > 0 && e.payload.progress < 1).length).toBeGreaterThan(0);
    expect(op.events.some((e) => e.event === 'interaction:result')).toBe(false); // the Operator gets no interaction results

    expect((await use(ex, 'generator')).ok).toBe(true);
    expect(await ex.waitFor('interaction:result', (r) => r.result === 'RESTORED', 8000)).toEqual({ objectId: 'generator', result: 'RESTORED', progress: 1 });
    await until(() => objectives(ex).GENERATOR === 'COMPLETED' && objectives(ex).TERMINALS === 'AVAILABLE');
    expect(objectives(ex).EXTRACTION).toBe('LOCKED'); // the logs come first
    await until(() => ex.last('mission:timer').lockdownMs === null && op.last('mission:timer').lockdownMs === null); // the lockdown is over
    await ex.waitFor('facility:alarm', (a) => !a.active && ex.events.filter((e) => e.event === 'facility:alarm').length > 1);
    const lit = await op.waitFor('facility:updated', (f) => f.power && f.cameras.every((c) => c.online) && op.events.filter((e) => e.event === 'facility:updated').length > 1);
    expect(lit.alarm).toBe(false);
    await ex.waitFor('player:state', (s) => s.signal === 'NORMAL' && s.position.x >= 9.0);
    expect((await use(ex, 'generator')).error.code).toBe('INVALID_PAYLOAD'); // already running
    expect(app.store.matches[0].events.map((e) => e.eventType)).toEqual(expect.arrayContaining(['POWER_FAILED', 'POWER_RESTORED']));

    // Terminal 1: ask, the Operator approves, hold E. Only the right role, only with a request waiting.
    expect((await op.send('terminal:approve', { terminalId: 'terminal-1' })).error.code).toBe('INVALID_PAYLOAD'); // nothing asked yet
    expect((await ex.send('terminal:approve', { terminalId: 'terminal-1' })).error.code).toBe('FORBIDDEN_ROLE');
    expect((await use(ex, 'terminal-1')).ok).toBe(true);
    expect(await ex.waitFor('interaction:result', (r) => r.objectId === 'terminal-1' && r.result === 'REQUESTED')).toBeTruthy();
    expect(await op.waitFor('terminal:request', (r) => r.terminalId === 'terminal-1')).toEqual({ terminalId: 'terminal-1', name: 'East room terminal' });
    await use(ex, 'terminal-1'); // asking again does not bother the Operator again
    await wait(150);
    expect(op.events.filter((e) => e.event === 'terminal:request' && e.payload.terminalId === 'terminal-1')).toHaveLength(1);
    expect((await op.send('terminal:approve', { terminalId: 'terminal-1' })).ok).toBe(true);
    expect(await ex.waitFor('interaction:result', (r) => r.objectId === 'terminal-1' && r.result === 'APPROVED')).toBeTruthy();
    expect((await op.send('terminal:approve', { terminalId: 'terminal-1' })).error.code).toBe('INVALID_PAYLOAD'); // only once
    expect((await use(ex, 'terminal-1')).ok).toBe(true);
    expect(await ex.waitFor('interaction:result', (r) => r.objectId === 'terminal-1' && r.result === 'STARTED' && r.progress === 0)).toBeTruthy();
    expect(await ex.waitFor('interaction:result', (r) => r.objectId === 'terminal-1' && r.result === 'COLLECTED', 8000)).toBeTruthy();
    await until(() => objective(op, 'TERMINALS')?.done === 1);
    expect(objective(op, 'TERMINALS')).toEqual({ key: 'TERMINALS', status: 'IN_PROGRESS', done: 1, total: 2 });
    expect((await use(ex, 'terminal-1')).error.code).toBe('INVALID_PAYLOAD'); // downloaded once, no second reward

    // Terminal 2: the Operator's connection drops with the request unanswered. It comes back when they do.
    expect((await use(ex, 'terminal-2')).ok).toBe(true);
    await op.waitFor('terminal:request', (r) => r.terminalId === 'terminal-2');
    op.socket.close();
    await ex.waitFor('mission:timer', (t) => t.paused);
    await wait(200);
    op.clear();
    await op.open();
    await op.send('session:resume', { matchId });
    expect(await op.waitFor('terminal:request', (r) => r.terminalId === 'terminal-2')).toEqual({ terminalId: 'terminal-2', name: 'East room terminal' });
    expect((await op.send('terminal:approve', { terminalId: 'terminal-2' })).ok).toBe(true);
    await ex.waitFor('interaction:result', (r) => r.objectId === 'terminal-2' && r.result === 'APPROVED');
    expect((await use(ex, 'terminal-2')).ok).toBe(true);
    expect(await ex.waitFor('interaction:result', (r) => r.objectId === 'terminal-2' && r.result === 'COLLECTED', 8000)).toBeTruthy();
    await until(() => objectives(op).TERMINALS === 'COMPLETED' && objectives(op).EXTRACTION === 'AVAILABLE');
    expect(objective(op, 'TERMINALS')).toEqual({ key: 'TERMINALS', status: 'COMPLETED', done: 2, total: 2 });

    // The last sample.
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 10.2);
    expect((await use(ex, 'research-data-3')).ok).toBe(true);
    await until(() => objective(op, 'RESEARCH_DATA')?.status === 'COMPLETED');
    expect(objective(op, 'RESEARCH_DATA')).toEqual({ key: 'RESEARCH_DATA', status: 'COMPLETED', done: 3, total: 3 });

    // The Explorer's connection drops and comes back: nothing is lost.
    const before = ex.last('mission:timer').remainingMs;
    ex.socket.close();
    expect(await op.waitFor('mission:timer', (t) => t.paused && op.events.filter((e) => e.event === 'mission:timer').length > 0)).toMatchObject({ paused: true });
    await wait(300);
    ex.clear();
    await ex.open();
    await ex.send('session:resume', { matchId });
    const restored = await ex.waitFor('session:restored');
    expect(restored.inventory).toEqual(['access-card', 'research-data-2', 'access-card-2', 'research-data-1', 'research-data-3']);
    expect(restored.health).toBe(100);
    await until(() => Object.keys(objectives(ex)).length === 4);
    expect(objectives(ex)).toEqual({ GENERATOR: 'COMPLETED', TERMINALS: 'COMPLETED', RESEARCH_DATA: 'COMPLETED', EXTRACTION: 'AVAILABLE' });
    expect(objective(ex, 'TERMINALS')).toMatchObject({ done: 2, total: 2 });
    expect(objective(ex, 'RESEARCH_DATA')).toMatchObject({ done: 3, total: 3 });
    expect(ex.last('facility:alarm')).toEqual({ active: false });
    const after = await ex.waitFor('mission:timer');
    expect(after).toMatchObject({ lockdownMs: null });
    expect(after.remainingMs).toBeLessThanOrEqual(before);
    expect(before - after.remainingMs).toBeLessThan(2000); // the pause did not eat the clock

    // The extraction door: the Explorer asks, the Operator unlocks it with the second keycard.
    await walkUntil(ex, 0, 1, (s) => s.position.y >= 2.4);
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 11.0);
    expect((await ex.send('door:unlock-request', { doorId: 'door-extraction' })).ok).toBe(true);
    await op.waitFor('door:unlock-request', (r) => r.doorId === 'door-extraction');
    expect((await op.send('door:unlock', { doorId: 'door-extraction' })).ok).toBe(true);
    await ex.waitFor('door:updated', (d) => d.doorId === 'door-extraction' && d.state === 'CLOSED');
    expect((await use(ex, 'door-extraction')).ok).toBe(true);
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 13.6);
    await walkUntil(ex, 0, -1, (s) => s.position.y <= 1.6);
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 14.1);
    expect((await use(ex, 'extraction')).ok).toBe(true);
    const ended = await ex.waitFor('game:ended');
    expect(await op.waitFor('game:ended')).toEqual(ended);
    expect(ex.events.findIndex((e) => e.event === 'interaction:result' && e.payload.result === 'EXTRACTED')).toBeGreaterThan(-1);

    expect(ended).toMatchObject({ outcome: 'SUCCESS', reason: 'EXTRACTED', health: 100 });
    expect(ended.objectives).toEqual([
      { key: 'GENERATOR', status: 'COMPLETED' },
      { key: 'TERMINALS', status: 'COMPLETED', done: 2, total: 2 },
      { key: 'RESEARCH_DATA', status: 'COMPLETED', done: 3, total: 3 },
      { key: 'EXTRACTION', status: 'COMPLETED' },
    ]);
    expect(ended.breakdown.map((l) => l.key)).toEqual(['GENERATOR', 'TERMINALS', 'RESEARCH_DATA', 'ESCAPE', 'TIME_BONUS', 'HEALTH_BONUS', 'DIFFICULTY_BONUS']);
    const line = (key) => ended.breakdown.find((l) => l.key === key);
    expect([line('GENERATOR').points, line('TERMINALS').points, line('RESEARCH_DATA').points, line('ESCAPE').points, line('HEALTH_BONUS').points]).toEqual([500, 300, 300, 500, 300]);
    expect([line('TERMINALS').amount, line('RESEARCH_DATA').amount]).toEqual([2, 3]);
    expect(line('TIME_BONUS').amount).toBeGreaterThan(1100);
    expect(ended.score).toBe(ended.breakdown.reduce((sum, l) => sum + l.points, 0));
    expect(ended.durationMs).toBeLessThan(90000);

    // No second ending, nothing works afterwards.
    await wait(300);
    expect(ex.events.filter((e) => e.event === 'game:ended')).toHaveLength(1);
    expect((await use(ex, 'generator')).error.code).toBe('MATCH_NOT_RUNNING');
    expect((await ex.send('interaction:cancel')).error.code).toBe('MATCH_NOT_RUNNING');
    expect((await op.send('terminal:approve', { terminalId: 'terminal-1' })).error.code).toBe('MATCH_NOT_RUNNING');

    // Saved.
    const [match] = app.store.matches;
    expect(match.status).toBe('COMPLETED');
    expect(match.result).toMatchObject({ outcome: 'SUCCESS', score: ended.score, duration: ended.durationMs });
    expect(match.objectives.map((o) => [o.key, o.status])).toEqual([['GENERATOR', 'COMPLETED'], ['TERMINALS', 'COMPLETED'], ['RESEARCH_DATA', 'COMPLETED'], ['EXTRACTION', 'COMPLETED']]);
    const saved = match.events.find((e) => e.eventType === 'MISSION_ENDED').payload;
    expect(saved).toMatchObject({ reason: 'EXTRACTED', outcome: 'SUCCESS', score: ended.score });
    expect(match.events.filter((e) => e.eventType === 'ITEM_COLLECTED').map((e) => e.payload.objectId)).toEqual(['access-card', 'research-data-2', 'access-card-2', 'research-data-1', 'research-data-3']);
    expect(match.events.filter((e) => e.eventType === 'TERMINAL_APPROVED').map((e) => e.payload.terminalId)).toEqual(['terminal-1', 'terminal-2']);
    expect(match.events.filter((e) => e.eventType === 'TERMINAL_DOWNLOADED').map((e) => e.payload.terminalId)).toEqual(['terminal-1', 'terminal-2']);

    // Only the two players can read it.
    const exList = await api('', ex);
    expect(exList.body.data).toEqual([expect.objectContaining({ matchId, outcome: 'SUCCESS', score: ended.score, durationMs: ended.durationMs, role: 'EXPLORER' })]);
    expect((await api('', op)).body.data[0].role).toBe('OPERATOR');
    const detail = await api(`/${matchId}`, op);
    expect(detail.body.data).toMatchObject({ matchId, outcome: 'SUCCESS', health: 100, role: 'OPERATOR', breakdown: ended.breakdown, objectives: ended.objectives });
    const outsider = await app.player('outsider');
    expect(await api(`/${matchId}`, outsider)).toMatchObject({ status: 403, body: { error: { code: 'FORBIDDEN' } } });
    expect((await api('', outsider)).body.data).toEqual([]);
    expect((await api('/nope', ex)).status).toBe(403);
    expect((await api('')).status).toBe(401);
  }, 120000);

  it('checks who may hold, let go or approve', async () => {
    const { ex, op } = await begin();
    expect((await op.send('interaction:cancel')).error.code).toBe('FORBIDDEN_ROLE');
    expect((await ex.send('interaction:cancel')).ok).toBe(true); // nothing to cancel is fine
    expect((await ex.send('interaction:cancel', { extra: 1 })).error.code).toBe('INVALID_PAYLOAD');
    expect((await ex.send('terminal:approve', { terminalId: 'terminal-1' })).error.code).toBe('FORBIDDEN_ROLE');
    expect((await op.send('terminal:approve', { terminalId: 'terminal-1' })).error.code).toBe('INVALID_PAYLOAD');
    expect((await op.send('terminal:approve', { terminalId: 'terminal-1', extra: 1 })).error.code).toBe('INVALID_PAYLOAD');
    expect((await op.send('terminal:approve', {})).error.code).toBe('INVALID_PAYLOAD');
  });
});

describe('the clock and the lockdown', () => {
  it('fails the mission when time runs out, keeps the result, and scores nothing for nothing', async () => {
    const t0 = Date.now();
    const { ex, op, matchId } = await begin({ matchDurationMs: 1500 });
    const ended = await ex.waitFor('game:ended', () => true, 6000);
    expect(await op.waitFor('game:ended')).toEqual(ended);
    expect(Date.now() - t0).toBeGreaterThan(1300);
    expect(ended).toMatchObject({ outcome: 'FAILURE', reason: 'TIME_UP', score: 0, health: 100 });
    expect(ended.durationMs).toBeGreaterThanOrEqual(1450);
    expect(ended.durationMs).toBeLessThan(1700);
    expect(ended.objectives.map((o) => o.status)).toEqual(['FAILED', 'FAILED', 'FAILED', 'FAILED']);
    expect(ended.objectives[1]).toEqual({ key: 'TERMINALS', status: 'FAILED', done: 0, total: 2 });
    expect(ended.objectives[2]).toEqual({ key: 'RESEARCH_DATA', status: 'FAILED', done: 0, total: 3 });
    expect(ended.breakdown).toHaveLength(7);
    expect(ended.breakdown.every((l) => l.points === 0 && l.earned === false)).toBe(true);
    expect(ex.events.filter((e) => e.event === 'mission:timer').some((e) => e.payload.remainingMs <= 1000)).toBe(true);
    expect(app.store.matches[0]).toMatchObject({ status: 'FAILED', result: { outcome: 'FAILURE', score: 0 } });
    expect(app.store.matches[0].events.find((e) => e.eventType === 'MISSION_ENDED').payload.reason).toBe('TIME_UP');
    expect((await api(`/${matchId}`, ex)).body.data.objectives).toHaveLength(4);
  });

  it('locks the facility down when the generator is not restarted in time', async () => {
    const { ex, op } = await begin({ lockdownMs: 1500 });
    await use(ex, 'access-card');
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 3.6);
    await ex.send('door:unlock-request', { doorId: 'door-security' });
    await op.waitFor('door:unlock-request');
    await op.send('door:unlock', { doorId: 'door-security' });
    await op.waitFor('door:updated');
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 4.1);
    await use(ex, 'door-security');
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 6.3); // the power fails and the lockdown starts
    const started = await ex.waitFor('mission:timer', (t) => t.lockdownMs !== null);
    expect(started.lockdownMs).toBeLessThanOrEqual(1500);
    const ended = await ex.waitFor('game:ended', () => true, 6000);
    expect(await op.waitFor('game:ended')).toEqual(ended);
    expect(ended).toMatchObject({ outcome: 'FAILURE', reason: 'LOCKDOWN', score: 0, health: 100 });
    expect(ended.durationMs).toBeLessThan(10000); // the match clock had plenty left
    expect(ended.objectives.map((o) => o.status)).toEqual(['FAILED', 'FAILED', 'FAILED', 'FAILED']);
    expect(app.store.matches[0].events.find((e) => e.eventType === 'MISSION_ENDED').payload.reason).toBe('LOCKDOWN');
    expect(app.store.matches[0].status).toBe('FAILED');
  }, 30000);

  it('stops while a player is away and carries on when they return', async () => {
    const { ex, op, matchId } = await begin({ matchDurationMs: 3000 });
    const started = Date.now();
    await wait(500);
    op.socket.close();
    expect(await ex.waitFor('mission:timer', (t) => t.paused)).toMatchObject({ paused: true });
    await wait(1800);
    expect(ex.events.some((e) => e.event === 'game:ended')).toBe(false);
    op.clear();
    await op.open();
    await op.send('session:resume', { matchId });
    expect(await ex.waitFor('mission:timer', (t) => !t.paused && t.remainingMs < 3000 && ex.events.some((e) => e.payload?.paused))).toMatchObject({ paused: false });
    const ended = await ex.waitFor('game:ended', () => true, 6000);
    expect(ended.outcome).toBe('FAILURE');
    expect(ended.durationMs).toBeGreaterThanOrEqual(2950);
    expect(ended.durationMs).toBeLessThan(3200); // game time, not wall time
    expect(Date.now() - started).toBeGreaterThan(4000); // the real time was longer: the pause was free
  }, 20000);
});

describe('after the mission: back to a lobby', () => {
  const ofRoom = (p, status) => p.events.findLast((e) => e.event === 'room:updated' && e.payload.status === status)?.payload;

  it('puts the same two players in a fresh lobby room, nobody ready, and a second mission can start', async () => {
    const { ex, op, matchId } = await begin({ matchDurationMs: 1200 });
    const old = ofRoom(ex, 'STARTED');
    await ex.waitFor('game:ended', () => true, 6000);
    // The first lobby was FULL too, so look for the room that is not the finished match's.
    const lobby = await ex.waitFor('room:updated', (r) => r.status === 'FULL' && r.roomId !== old.roomId, 3000);
    expect(await op.waitFor('room:updated', (r) => r.status === 'FULL' && r.roomId !== old.roomId)).toEqual(lobby);
    expect(lobby.roomId).not.toBe(old.roomId);
    expect(lobby.code).not.toBe(old.code);
    expect(lobby.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(lobby.hostId).toBe(old.hostId);
    expect(lobby.players.map((p) => [p.userId, p.role, p.ready])).toEqual(old.players.map((p) => [p.userId, p.role, false]));
    expect(app.store.rooms.get(old.roomId).status).toBe('COMPLETED'); // the finished match keeps its own room as history

    // The normal lobby takes over: choose a role, ready, host starts.
    expect((await ex.send('player:select-role', { role: 'OPERATOR' })).ok).toBe(true);
    const swapped = await op.waitFor('room:updated', (r) => r.roomId === lobby.roomId && r.players.find((p) => p.userId === lobby.players[0].userId).role === 'OPERATOR');
    expect(swapped.players.find((p) => p.userId !== lobby.players[0].userId).role).toBe('EXPLORER'); // the roles swapped
    expect((await ex.send('player:ready', { ready: true })).ok).toBe(true);
    expect((await op.send('player:ready', { ready: true })).ok).toBe(true);
    await ex.waitFor('room:updated', (r) => r.status === 'READY');
    expect((await op.send('game:start')).error.code).toBe('FORBIDDEN'); // only the host
    expect((await ex.send('game:start')).ok).toBe(true);
    const second = await ex.waitFor('game:started', (g) => g.matchId !== matchId);
    expect(second.role).toBe('OPERATOR'); // the new roles count
    expect(app.store.matches).toHaveLength(2);
    expect(app.store.matches[1].roomId).toBe(lobby.roomId);
  }, 30000);

  it('lets a player leave from the lobby, and the other waits there alone', async () => {
    const { ex, op } = await begin({ matchDurationMs: 1200 });
    const old = ofRoom(op, 'STARTED');
    await ex.waitFor('game:ended', () => true, 6000);
    const lobby = await op.waitFor('room:updated', (r) => r.status === 'FULL' && r.roomId !== old.roomId);
    expect((await ex.send('room:leave')).ok).toBe(true);
    const alone = await op.waitFor('room:updated', (r) => r.status === 'WAITING_FOR_PLAYERS' && r.roomId === lobby.roomId);
    expect(alone.players.map((p) => p.userId)).toEqual([lobby.players.find((p) => p.role === 'OPERATOR').userId]);
    expect(alone.hostId).toBe(alone.players[0].userId); // the one who stayed hosts now
    expect((await ex.send('player:ready', { ready: true })).error.code).toBe('ROOM_NOT_FOUND'); // not in a room any more
  }, 20000);

  it('does not open a lobby after an abandoned mission', async () => {
    const { ex, op } = await begin();
    await ex.send('room:leave');
    const ended = await op.waitFor('game:ended');
    expect(ended).toMatchObject({ outcome: 'ABANDONED', reason: 'ABANDONED', score: 0 });
    expect(ended.breakdown).toHaveLength(7);
    await wait(400);
    const afterEnd = op.events.slice(op.events.findIndex((e) => e.event === 'game:ended'));
    expect(afterEnd.some((e) => e.event === 'room:updated' && e.payload.status === 'FULL')).toBe(false); // nothing to go back to
  });
});

describe('voice and the signal', () => {
  it('cuts voice for both players when the Explorer comes near a hazard, and refuses it while Critical', async () => {
    const map = { ...base, objects: base.objects.map((o) => (o.id === 'hazard-1' ? { ...o, x: 4, y: 3 } : o)) };
    const { ex, op } = await begin({}, map);
    expect(latest(ex).signal).toBe('NORMAL');
    expect((await ex.send('voice:join')).ok).toBe(true);
    expect((await op.send('voice:join')).ok).toBe(true);
    await walkUntil(ex, 1, 0, (s) => s.signal === 'CRITICAL');
    await ex.waitFor('voice:leave');
    await op.waitFor('voice:leave');
    expect((await ex.send('voice:offer', { sdp: 'o' })).error.code).toBe('NOT_IN_VOICE'); // they were removed
    expect((await op.send('voice:join')).error.code).toBe('VOICE_UNAVAILABLE');
    await walkUntil(ex, -1, 0, (s) => s.signal === 'NORMAL');
    expect((await op.send('voice:join')).ok).toBe(true); // they have to join again
  }, 20000);
});

describe('the Explorer going down', () => {
  it('a hazard costs 25 health, the radio goes Critical, and zero health ends the mission with the objective points kept', async () => {
    const map = { ...base, objects: base.objects.map((o) => (o.id === 'hazard-1' ? { ...o, x: 2, y: 2 } : o)) };
    const { ex, op } = await begin({}, map);
    await walkUntil(ex, 1, 0, (s) => s.position.x >= 2.1);
    expect((await ex.waitFor('player:state', (s) => s.health === 75)).health).toBe(75);
    expect(latest(ex).signal).toBe('CRITICAL');
    expect((await op.waitFor('player:state', (s) => s.explorer.health === 75)).explorer.health).toBe(75); // the Operator sees the health
    const ended = await ex.waitFor('game:ended', () => true, 9000);
    expect(ended).toMatchObject({ outcome: 'FAILURE', health: 0, score: 0 });
    expect(app.store.matches[0].events.find((e) => e.eventType === 'MISSION_ENDED').payload.reason).toBe('EXPLORER_DOWN');
    expect(ended.durationMs).toBeLessThan(9000);
  }, 20000);
});
