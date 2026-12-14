import { DoorState } from '@signal-lost/shared';
import { doorAt, tileAt } from '../map/tiles.js';

// Half the width of the Explorer's square hitbox, in tiles.
export const PLAYER_HALF_SIZE = 0.3;

const EPSILON = 1e-6;

function isDoorOpen(door, doorStates) {
  return (doorStates[door.id] ?? door.state) === DoorState.OPEN;
}

export function isBlocked(map, doorStates, x, y) {
  if (tileAt(map, x, y) !== 'FLOOR') return true;
  const door = doorAt(map, x, y);
  return door ? !isDoorOpen(door, doorStates) : false;
}

export function blocksSight(map, doorStates, x, y) {
  if (tileAt(map, x, y) === 'WALL') return true;
  const door = doorAt(map, x, y);
  return door ? !isDoorOpen(door, doorStates) : false;
}

// Moves along one axis and stops flush against the first blocking tile.
export function sweepAxis(map, doorStates, position, axis, delta) {
  if (delta === 0) return position[axis];
  const other = axis === 'x' ? 'y' : 'x';
  const sign = Math.sign(delta);
  const target = position[axis] + delta;
  const laneStart = Math.floor(position[other] - PLAYER_HALF_SIZE + EPSILON);
  const laneEnd = Math.floor(position[other] + PLAYER_HALF_SIZE - EPSILON);
  const first = Math.floor(position[axis] + sign * (PLAYER_HALF_SIZE - EPSILON)) + sign;
  const last = Math.floor(target + sign * (PLAYER_HALF_SIZE - EPSILON));

  for (let cell = first; sign * cell <= sign * last; cell += sign) {
    for (let lane = laneStart; lane <= laneEnd; lane += 1) {
      const [x, y] = axis === 'x' ? [cell, lane] : [lane, cell];
      if (isBlocked(map, doorStates, x, y)) {
        const edge = sign > 0 ? cell : cell + 1;
        return edge - sign * PLAYER_HALF_SIZE;
      }
    }
  }
  return target;
}
