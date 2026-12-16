// Pure functions that build and read a match's state. No sockets, no database.
import { EXPLORER, PlayerRole, SignalCondition } from '@signal-lost/shared';
import { createDoorStates, getExplorerView, getRoomAt, getVisionRadius, spawnPosition } from '@signal-lost/game-core';

const round = (n) => Math.round(n * 10000) / 10000;
const point = ({ x, y }) => ({ x: round(x), y: round(y) });

export function createMatchState(map) {
  return {
    tick: 0,
    doorVersion: 0, // goes up whenever a door changes, so the cached view is rebuilt
    doorStates: createDoorStates(map),
    signal: SignalCondition.NORMAL,
    explorer: {
      position: spawnPosition(map),
      health: EXPLORER.MAX_HEALTH,
      alive: true,
      battery: 100,
      flashlight: true,
      inventory: [],
      collectedIds: [],
      sequence: 0, // the last input the server has used
    },
    viewCache: null,
  };
}

// The line of sight only changes when the Explorer enters a new tile, so we reuse it until then.
function viewOf(map, state) {
  const { position, flashlight, battery, collectedIds } = state.explorer;
  const radius = getVisionRadius({ flashlightOn: flashlight, battery });
  const key = [Math.floor(position.x), Math.floor(position.y), radius, state.doorVersion, collectedIds.length].join(',');
  if (state.viewCache?.key !== key) {
    state.viewCache = { key, view: getExplorerView({ map, doorStates: state.doorStates, position, radius, collectedIds }) };
  }
  return state.viewCache.view;
}

// What the Explorer may know: their own body and the tiles they can see. Never the map.
export function explorerPayload(map, state) {
  const e = state.explorer;
  const { visibleTiles, visibleObjects } = viewOf(map, state);
  return {
    sequence: e.sequence,
    tick: state.tick,
    position: point(e.position),
    health: e.health,
    battery: e.battery,
    flashlight: e.flashlight,
    inventory: e.inventory,
    signal: state.signal,
    visibleTiles,
    visibleObjects,
  };
}

// What the Operator may know about the Explorer.
export function operatorPayload(map, state) {
  const e = state.explorer;
  return {
    tick: state.tick,
    explorer: { position: point(e.position), health: e.health, alive: e.alive, roomId: getRoomAt(map, e.position) },
    signal: state.signal,
  };
}

// The Operator may see the facility layout. Objects and cameras are left out until Chat 6 decides what the Operator sees.
function operatorMap(map, state) {
  return {
    id: map.id,
    name: map.name,
    version: map.version,
    tiles: map.tiles,
    rooms: map.rooms,
    doors: map.doors.map(({ id, x, y }) => ({ id, x, y, state: state.doorStates[id] })),
  };
}

// A full snapshot for one role, sent when a player joins or comes back.
export function restoredPayload(role, matchId, map, state) {
  if (role === PlayerRole.EXPLORER) return { role, matchId, ...explorerPayload(map, state) };
  return { role, matchId, ...operatorPayload(map, state), map: operatorMap(map, state) };
}
