import { describe, expect, it } from 'vitest';
import { isGameKey, readInput } from '../src/game/input.js';

describe('keyboard input', () => {
  it('combines keys into a diagonal', () => {
    expect(readInput(new Set(['KeyW', 'ArrowRight'])).direction).toEqual({ x: 1, y: -1 });
  });
  it('cancels opposite keys and does not double speed', () => {
    expect(readInput(new Set(['KeyA', 'KeyD'])).direction).toEqual({ x: 0, y: 0 });
    expect(readInput(new Set(['KeyD', 'ArrowRight'])).direction).toEqual({ x: 1, y: 0 });
  });
  it('sprints with Space only, leaving Shift for push-to-talk', () => {
    expect(readInput(new Set(['Space'])).sprint).toBe(true);
    expect(isGameKey('ShiftLeft')).toBe(false);
  });
});
