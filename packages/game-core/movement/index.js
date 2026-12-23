import { EXPLORER, GAME } from '@signal-lost/shared';
import { sweepAxis } from '../collision/index.js';

export const TICK_SECONDS = 1 / GAME.TICK_RATE;
const MAX_STEP_SECONDS = 0.25;

// Position is in tiles (not pixels). Returns a new object; nothing is mutated.
export function movePlayer({ map, doorStates = {}, position, direction, sprint = false, dt = TICK_SECONDS }) {
  const dx = Math.sign(direction.x) || 0;
  const dy = Math.sign(direction.y) || 0;
  const seconds = Math.min(Math.max(dt, 0) || 0, MAX_STEP_SECONDS);
  const speed = sprint === true ? EXPLORER.SPRINT_TILES_PER_SECOND : EXPLORER.WALK_TILES_PER_SECOND;
  const length = Math.hypot(dx, dy) || 1; // keeps diagonals the same speed
  const distance = speed * seconds;

  const x = sweepAxis(map, doorStates, position, 'x', (dx / length) * distance);
  const y = sweepAxis(map, doorStates, { x, y: position.y }, 'y', (dy / length) * distance);
  const velocity = seconds === 0 ? { x: 0, y: 0 } : { x: (x - position.x) / seconds, y: (y - position.y) / seconds };
  return { position: { x, y }, velocity };
}

// Which way a player faces after an input. Turning needs no movement: pressing into a wall still turns.
// A diagonal keeps the current side when it can, otherwise it turns sideways.
export function facingFor({ x, y }, current = 'down') {
  if (x === 0 && y === 0) return current;
  if (y === 0) return x > 0 ? 'right' : 'left';
  if (x === 0) return y > 0 ? 'down' : 'up';
  if ((x > 0 && current === 'right') || (x < 0 && current === 'left') || (y > 0 && current === 'down') || (y < 0 && current === 'up')) return current;
  return x > 0 ? 'right' : 'left';
}
