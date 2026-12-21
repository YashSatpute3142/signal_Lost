// Door rules. Changes the match state only; no sockets, no database.
import { DoorState, ErrorCode } from '@signal-lost/shared';
import { cardFor } from '@signal-lost/game-core';
import { RoomError } from '../../modules/rooms/rooms.js';
import { cardName } from '../missions/index.js';

export const REACH = 1.6; // tiles, from the Explorer to the middle of a door or item

const fail = (code, message) => new RoomError(code, message);
export const distance = (p, tile) => Math.hypot(p.x - (tile.x + 0.5), p.y - (tile.y + 0.5));
// The Explorer is 0.6 tiles wide, so this is true while any part of them is in the doorway.
const inDoorway = (p, door) => Math.abs(p.x - (door.x + 0.5)) < 0.8 && Math.abs(p.y - (door.y + 0.5)) < 0.8;

function setDoor(state, id, next) {
  state.doorStates[id] = next;
  state.doorVersion += 1;
}

// E on a door the Explorer can see and reach. Opens or closes it, unless it is locked.
export function useDoor(map, state, doorId) {
  const current = state.doorStates[doorId];
  if (current === DoorState.LOCKED) return { objectId: doorId, result: 'LOCKED' };
  const next = current === DoorState.OPEN ? DoorState.CLOSED : DoorState.OPEN;
  const door = map.doors.find((d) => d.id === doorId);
  if (next === DoorState.CLOSED && inDoorway(state.explorer.position, door)) throw fail(ErrorCode.OUT_OF_RANGE, 'Step out of the doorway first.');
  setDoor(state, doorId, next);
  return { objectId: doorId, result: next, doorId };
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
  if (!state.facility.power) throw fail(ErrorCode.DOOR_POWER_REQUIRED, 'Facility power is unavailable.');
  // Each locked door names the card that opens it.
  const card = cardFor(door);
  if (!state.explorer.inventory.includes(card)) throw fail(ErrorCode.CARD_REQUIRED, `The Explorer does not have the ${cardName(card)} yet.`);
  setDoor(state, doorId, DoorState.CLOSED);
  state.unlockRequests.delete(doorId);
  return true;
}
