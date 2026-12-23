// Pure functions that build and read a match's state. No sockets, no database.
import { EXPLORER, PlayerRole, SignalCondition } from '@signal-lost/shared';
import { createDoorStates, createMission, getExplorerView, getRoomAt, getVisionCone, getVisionRadius, spawnPosition } from '@signal-lost/game-core';

const round = (n) => Math.round(n * 10000) / 10000;
const point = ({ x, y }) => ({ x: round(x), y: round(y) });

const count = (map, type) => map.objects.filter((o) => o.type === type).length;

export function createMatchState(map) {
  return {
    tick: 0,
    doorVersion: 0, // goes up whenever a door changes, so the cached view is rebuilt
    doorStates: createDoorStates(map),
    signal: SignalCondition.NORMAL,
    signalPinned: null, // a development test signal that stays fixed
    facility: { power: true, alarm: false }, // the Operator sees this; the Explorer only gets the alarm
    mission: createMission({ terminals: count(map, 'TERMINAL'), samples: count(map, 'RESEARCH_DATA') }),
    // Each terminal: IDLE, REQUESTED (the Explorer asked), APPROVED (the Operator said yes), DOWNLOADED.
    terminals: Object.fromEntries(map.objects.filter((o) => o.type === 'TERMINAL').map((o) => [o.id, 'IDLE'])),
    explorer: {
      position: spawnPosition(map),
      health: EXPLORER.MAX_HEALTH,
      alive: true,
      battery: 100,
      flashlight: true,
      facing: 'down', // the way the Explorer last turned; the flashlight beam points this way
      inventory: [],
      collectedIds: [],
      sequence: 0, // the last input the server has used
      hazardImmuneMs: 0, // protection left after a hazard hit
    },
    viewCache: null,
    explored: new Map(), // "x,y" -> the tile as the Explorer last saw it
    visitedRooms: new Set(),
    unlockRequests: new Set(),
  };
}

// The line of sight only changes when the Explorer enters a new tile, so we reuse it until then.
export function viewOf(map, state) {
  const { position, flashlight, battery, collectedIds, facing } = state.explorer;
  const radius = getVisionRadius({ flashlightOn: flashlight, battery });
  const cone = getVisionCone({ flashlightOn: flashlight, battery, facing });
  const key = [Math.floor(position.x), Math.floor(position.y), radius, cone ? facing : '-', state.doorVersion, collectedIds.length].join(',');
  if (state.viewCache?.key !== key) {
    state.viewCache = { key, view: getExplorerView({ map, doorStates: state.doorStates, position, radius, cone, collectedIds }) };
    for (const tile of state.viewCache.view.visibleTiles) state.explored.set(`${tile.x},${tile.y}`, tile);
    const room = getRoomAt(map, position);
    if (room) state.visitedRooms.add(room);
  }
  return state.viewCache.view;
}

const named = (map, id) => ({ id, name: map.rooms.find((r) => r.id === id).name });

// What the Explorer may know: their own body, the tiles they can see and the rooms they entered. Never the map.
export function explorerPayload(map, state) {
  const e = state.explorer;
  const { visibleTiles, visibleObjects } = viewOf(map, state);
  return {
    sequence: e.sequence,
    tick: state.tick,
    position: point(e.position),
    health: e.health,
    battery: Math.ceil(e.battery), // whole percent; never 0 while there is charge
    flashlight: e.flashlight,
    facing: e.facing,
    inventory: e.inventory,
    signal: state.signal,
    visibleTiles,
    visibleObjects,
    roomId: getRoomAt(map, e.position),
    discoveredRooms: [...state.visitedRooms].map((id) => named(map, id)),
  };
}

export const doorList = (map, state) => map.doors.map(({ id, x, y, electronic }) => ({ id, x, y, electronic, state: state.doorStates[id] }));

// What the Operator may know about the facility's systems. Cameras need power.
export function facilityPayload(map, state) {
  const { power, alarm } = state.facility;
  return { power, alarm, doors: doorList(map, state), cameras: map.cameras.map(({ id }) => ({ id, online: power })) };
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

// The Operator may see the layout, doors and camera positions. Items and hazards are only visible through cameras.
function operatorMap(map, state) {
  return {
    id: map.id,
    name: map.name,
    version: map.version,
    tiles: map.tiles,
    rooms: map.rooms,
    doors: doorList(map, state),
    cameras: map.cameras.map(({ id, name, x, y }) => ({ id, name, x, y })),
  };
}

// A full snapshot for one role, sent when a player joins or comes back.
export function restoredPayload(role, matchId, map, state) {
  if (role === PlayerRole.EXPLORER) {
    const current = explorerPayload(map, state); // first, so the current view is in the history
    return { role, matchId, ...current, exploredTiles: [...state.explored.values()] };
  }
  return { role, matchId, ...operatorPayload(map, state), map: operatorMap(map, state), unlockRequests: [...state.unlockRequests] };
}
