// Door and access card rules. Changes the match state only; no sockets, no database.
import { DoorState, ErrorCode } from '@signal-lost/shared';
import { ObjectType } from '@signal-lost/game-core';
import { RoomError } from '../../modules/rooms/rooms.js';
import { viewOf } from '../state/match-state.js';

export const REACH = 1.6; // tiles, from the Explorer to the middle of the door or item

const fail = (code, message) => new RoomError(code, message);
const distance = (p, tile) => Math.hypot(p.x - (tile.x + 0.5), p.y - (tile.y + 0.5));
// The Explorer is 0.6 tiles wide, so this is true while any part of them is in the doorway.
const inDoorway = (p, door) => Math.abs(p.x - (door.x + 0.5)) < 0.8 && Math.abs(p.y - (door.y + 0.5)) < 0.8;

function setDoor(state, id, next) {
  state.doorStates[id] = next;
  state.doorVersion += 1;
}

// E key. Only things the Explorer can see right now and can reach. Unknown and unseen ids
// get the same answer, so nobody can probe for hidden things.
export function interact(map, state, objectId) {
  const e = state.explorer;
  const seen = viewOf(map, state).visibleObjects.find((o) => o.id === objectId);
  if (!seen || distance(e.position, seen) > REACH) throw fail(ErrorCode.OUT_OF_RANGE, 'Move closer first.');

  if (seen.type === ObjectType.ACCESS_CARD) {
    e.collectedIds.push(objectId);
    e.inventory.push(objectId);
    return { objectId, result: 'PICKED_UP' };
  }
  if (seen.type !== 'DOOR') throw fail(ErrorCode.INVALID_PAYLOAD, 'That cannot be used yet.');

  const current = state.doorStates[objectId];
  if (current === DoorState.LOCKED) return { objectId, result: 'LOCKED' };
  const next = current === DoorState.OPEN ? DoorState.CLOSED : DoorState.OPEN;
  const door = map.doors.find((d) => d.id === objectId);
  if (next === DoorState.CLOSED && inDoorway(e.position, door)) throw fail(ErrorCode.OUT_OF_RANGE, 'Step out of the doorway first.');
  setDoor(state, objectId, next);
  return { objectId, result: next, doorId: objectId };
}

// The Explorer asks for a locked door they have already seen.
export function requestUnlock(map, state, doorId) {
  const door = map.doors.find((d) => d.id === doorId);
  if (!door || !state.explored.has(`${door.x},${door.y}`)) throw fail(ErrorCode.OUT_OF_RANGE, 'You have not found that door.');
  if (!door.electronic || state.doorStates[doorId] !== DoorState.LOCKED) throw fail(ErrorCode.INVALID_PAYLOAD, 'That door does not need unlocking.');
  state.unlockRequests.add(doorId);
}

// The Operator unlocks an electronic door. Returns true if something changed.
export function unlock(map, state, doorId) {
  const door = map.doors.find((d) => d.id === doorId);
  if (!door?.electronic) throw fail(ErrorCode.INVALID_PAYLOAD, 'That door cannot be controlled from here.');
  if (state.doorStates[doorId] !== DoorState.LOCKED) return false;
  if (!state.explorer.inventory.includes('access-card')) throw fail(ErrorCode.CARD_REQUIRED, 'The Explorer does not have the access card yet.');
  setDoor(state, doorId, DoorState.CLOSED);
  state.unlockRequests.delete(doorId);
  return true;
}
