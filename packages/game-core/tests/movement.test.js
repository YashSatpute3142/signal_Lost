import { describe, expect, it } from 'vitest';
import { PLAYER_HALF_SIZE, createDoorStates, facingFor, movePlayer, spawnPosition, testMap } from '../index.js';

const move = (position, direction, extra = {}) => movePlayer({ map: testMap, position, direction, ...extra });
const walk = (position, direction, ticks, extra) => {
  let current = position;
  for (let i = 0; i < ticks; i += 1) current = move(current, direction, extra).position;
  return current;
};
const start = spawnPosition(testMap);

describe('movement', () => {
  it('walks 4 tiles/s and sprints 6 tiles/s', () => {
    expect(move(start, { x: 1, y: 0 }).velocity.x).toBeCloseTo(4);
    expect(move(start, { x: 1, y: 0 }, { sprint: true }).velocity.x).toBeCloseTo(6);
  });

  it('is not faster diagonally', () => {
    const { velocity } = move(start, { x: 1, y: 1 });
    expect(Math.hypot(velocity.x, velocity.y)).toBeCloseTo(4);
  });

  it('ignores oversized directions and time steps', () => {
    expect(move(start, { x: 50, y: 0 }).velocity.x).toBeCloseTo(4);
    expect(move(start, { x: 1, y: 0 }, { dt: 100 }).position.x).toBeCloseTo(start.x + 1);
    expect(move(start, { x: 1, y: 0 }, { dt: -1 }).position).toEqual(start);
  });
});

describe('collision', () => {
  it('stops flush against a wall', () => {
    expect(walk(start, { x: -1, y: 0 }, 40).x).toBeCloseTo(1 + PLAYER_HALF_SIZE);
  });

  it('slides along a wall', () => {
    const end = walk({ x: 1.3, y: 4.5 }, { x: -1, y: 1 }, 5);
    expect(end.x).toBeCloseTo(1.3);
    expect(end.y).toBeGreaterThan(4.5);
  });

  it('is stopped by a closed door and passes an open one', () => {
    const doorStates = createDoorStates(testMap);
    expect(walk(start, { x: 1, y: 0 }, 40, { doorStates }).x).toBeCloseTo(6 - PLAYER_HALF_SIZE);
    doorStates['door-manual'] = 'OPEN';
    expect(walk(start, { x: 1, y: 0 }, 40, { doorStates }).x).toBeGreaterThan(7);
  });

  it('is stopped by an obstacle', () => {
    expect(walk({ x: 8.5, y: 5.5 }, { x: 1, y: 0 }, 20).x).toBeCloseTo(9 - PLAYER_HALF_SIZE);
  });
});

describe('facing', () => {
  it('turns toward the pressed direction, and keeps it when nothing is pressed', () => {
    expect(facingFor({ x: 1, y: 0 }, 'down')).toBe('right');
    expect(facingFor({ x: 0, y: -1 }, 'down')).toBe('up');
    expect(facingFor({ x: 0, y: 0 }, 'left')).toBe('left');
  });

  it('a diagonal keeps the current side if it is one of the two, otherwise turns sideways', () => {
    expect(facingFor({ x: 1, y: 1 }, 'down')).toBe('down');
    expect(facingFor({ x: 1, y: 1 }, 'right')).toBe('right');
    expect(facingFor({ x: -1, y: 1 }, 'up')).toBe('left');
  });
});
