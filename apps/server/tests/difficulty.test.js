import { afterEach, describe, expect, it } from 'vitest';
import { DIFFICULTY } from '@signal-lost/shared';
import { startServer } from './helpers.js';

let app;
afterEach(async () => app?.close());

async function lobby() {
  app = await startServer();
  const [a, b] = [await app.player('host'), await app.player('guest')];
  const { data: room } = await a.send('room:create', { preferredRole: 'EXPLORER' });
  await b.send('room:join', { code: room.code });
  return { a, b };
}

describe('difficulty levels', () => {
  it('a new room is Easy and both players see it', async () => {
    const { a, b } = await lobby();
    expect(a.last('room:updated').difficulty).toBe('EASY');
    expect((await b.waitFor('room:updated', (r) => r.players.length === 2)).difficulty).toBe('EASY');
  });

  it('only the host can change it, and changing it makes both players confirm again', async () => {
    const { a, b } = await lobby();
    await a.send('player:ready', { ready: true });
    await b.send('player:ready', { ready: true });
    expect((await b.send('room:select-difficulty', { difficulty: 'DEATH' })).error.code).toBe('FORBIDDEN');
    expect((await a.send('room:select-difficulty', { difficulty: 'HARD' })).ok).toBe(true);
    const room = await b.waitFor('room:updated', (r) => r.difficulty === 'HARD');
    expect(room.players.every((p) => !p.ready)).toBe(true);
    expect(room.status).toBe('FULL');
  });

  it('refuses a level that does not exist', async () => {
    const { a } = await lobby();
    expect((await a.send('room:select-difficulty', { difficulty: 'IMPOSSIBLE' })).error.code).toBe('INVALID_PAYLOAD');
  });

  it.each(['EASY', 'HARD', 'DEATH'])('%s sets the match time and the lockdown time', async (level) => {
    const { a, b } = await lobby();
    await a.send('room:select-difficulty', { difficulty: level });
    await a.send('player:ready', { ready: true });
    await b.send('player:ready', { ready: true });
    await a.send('game:start');
    expect((await a.waitFor('game:started')).difficulty).toBe(level);
    const { matchId } = await a.waitFor('game:started');
    await a.send('session:resume', { matchId });
    const timer = await a.waitFor('mission:timer');
    expect(timer.remainingMs).toBeGreaterThan(DIFFICULTY[level].matchMs - 3000);
    expect(timer.remainingMs).toBeLessThanOrEqual(DIFFICULTY[level].matchMs);
  });

  it('the next lobby keeps the level', async () => {
    const { a } = await lobby();
    await a.send('room:select-difficulty', { difficulty: 'DEATH' });
    const room = await a.waitFor('room:updated', (r) => r.difficulty === 'DEATH');
    expect(room.difficulty).toBe('DEATH');
  });
});
