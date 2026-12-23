import { afterEach, describe, expect, it } from 'vitest';
import { EXPLORER } from '@signal-lost/shared';
import { startServer, wait } from './helpers.js';

let app;
afterEach(async () => app?.close());

describe('the flashlight beam on the server', () => {
  it('turns with the Explorer and sends only tiles inside the beam or right next to them', async () => {
    app = await startServer();
    const { a, b } = await app.readyPair();
    await a.send('game:start');
    for (const p of [a, b]) {
      const { matchId } = await p.waitFor('game:started');
      await p.send('session:resume', { matchId });
    }
    const first = await a.waitFor('session:restored');
    expect(first.facing).toBe('down'); // the way the Explorer stands at the start

    a.socket.emit('player:input', { sequence: 1, direction: { x: 1, y: 0 }, sprint: false });
    await wait(80);
    a.socket.emit('player:input', { sequence: 2, direction: { x: 1, y: 0 }, sprint: false });
    const state = await a.waitFor('player:state', (s) => s.facing === 'right' && s.sequence >= 2);

    const px = Math.floor(state.position.x);
    const py = Math.floor(state.position.y);
    const limit = (EXPLORER.VISION_CONE_HALF_ANGLE_DEG * Math.PI) / 180 + 1e-9;
    for (const tile of state.visibleTiles) {
      const dx = tile.x - px;
      const dy = tile.y - py;
      const close = Math.hypot(dx, dy) <= EXPLORER.VISION_AMBIENT_RADIUS + 1; // +1: walls next to seen floor are shown too
      const inBeam = Math.abs(Math.atan2(dy, dx)) <= limit + 0.6;
      expect(close || inBeam).toBe(true);
    }
    expect(state.visibleTiles.some((t) => t.x < px - 2)).toBe(false); // nothing far behind
  });

  it('the flashlight off shows only the small circle around the Explorer', async () => {
    app = await startServer();
    const { a, b } = await app.readyPair();
    await a.send('game:start');
    for (const p of [a, b]) {
      const { matchId } = await p.waitFor('game:started');
      await p.send('session:resume', { matchId });
    }
    await a.waitFor('session:restored');
    await a.send('player:flashlight', { on: false });
    const dark = await a.waitFor('player:state', (s) => s.flashlight === false);
    const { x, y } = { x: Math.floor(dark.position.x), y: Math.floor(dark.position.y) };
    for (const tile of dark.visibleTiles) expect(Math.hypot(tile.x - x, tile.y - y)).toBeLessThanOrEqual(EXPLORER.VISION_RADIUS_DARK + 1.5);
  });
});
