import { describe, expect, it } from 'vitest';
import { cornerLevel, fadeTiles } from '../src/game/light.js';

const tile = { x: 0, y: 0, type: 'FLOOR' };

describe('soft light', () => {
  it('fades a tile in and out instead of switching it', () => {
    const fade = fadeTiles(new Map(), [tile], 0.125);
    expect(fade.get('0,0').level).toBe(0.5);
    fadeTiles(fade, [], 0.0625);
    expect(fade.get('0,0').level).toBe(0.25);
    fadeTiles(fade, [], 0.125);
    expect(fade.size).toBe(0);
  });
  it('keeps the edge of the seen area fully dark', () => {
    expect(cornerLevel(fadeTiles(new Map(), [tile], 1), 0, 0)).toBe(0);
  });
});
