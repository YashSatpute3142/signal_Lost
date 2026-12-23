import { expect, it } from 'vitest';
import { EVENTS } from '@signal-lost/shared';
import { startServer } from './helpers.js';

it('10 matches at once: every Explorer moves and no tick is slow', async () => {
  const server = await startServer({ trustProxy: 1 });
  try {
    const rooms = [];
    for (let i = 0; i < 10; i++) {
      const [a, b] = [await server.player(`load_a${i}`), await server.player(`load_b${i}`)];
      const { data } = await a.send(EVENTS.ROOM_CREATE, { preferredRole: 'EXPLORER' });
      await b.send(EVENTS.ROOM_JOIN, { code: data.code });
      await a.send(EVENTS.PLAYER_READY, { ready: true });
      await b.send(EVENTS.PLAYER_READY, { ready: true });
      expect((await a.send(EVENTS.GAME_START)).ok).toBe(true);
      const { matchId } = await a.waitFor(EVENTS.GAME_STARTED);
      expect((await a.send(EVENTS.SESSION_RESUME, { matchId })).ok).toBe(true);
      rooms.push(a);
    }
    for (let sequence = 1; sequence <= 60; sequence++) {
      for (const a of rooms) a.socket.emit(EVENTS.PLAYER_INPUT, { sequence, direction: { x: sequence % 40 < 20 ? 1 : -1, y: 0 }, sprint: false });
      await new Promise((r) => setTimeout(r, 50));
    }
    for (const a of rooms) expect(a.last(EVENTS.PLAYER_STATE).sequence).toBeGreaterThan(40);
    const stats = server.sessions.stats();
    console.log('load test, 10 matches:', stats);
    expect(stats.maxTickMs).toBeLessThan(50);
  } finally {
    await server.close();
  }
}, 60000);
