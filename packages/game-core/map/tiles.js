// Characters used in a map file's "tiles" rows.
export const TILE_CHARS = Object.freeze({ '#': 'WALL', '.': 'FLOOR', o: 'OBSTACLE' });

export const ObjectType = Object.freeze({
  ACCESS_CARD: 'ACCESS_CARD',
  BATTERY: 'BATTERY',
  GENERATOR: 'GENERATOR',
  TERMINAL: 'TERMINAL',
  RESEARCH_DATA: 'RESEARCH_DATA',
  EXTRACTION: 'EXTRACTION',
  HAZARD: 'HAZARD',
});

export function tileAt(map, x, y) {
  // Anything outside the map counts as wall.
  return TILE_CHARS[map.tiles[y]?.[x]] ?? 'WALL';
}

export function doorAt(map, x, y) {
  return map.doors.find((door) => door.x === x && door.y === y);
}

export function createDoorStates(map) {
  return Object.fromEntries(map.doors.map((door) => [door.id, door.state]));
}

export function getRoomAt(map, position) {
  const x = Math.floor(position.x);
  const y = Math.floor(position.y);
  const room = map.rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  return room?.id ?? null;
}

export function spawnPosition(map) {
  return { x: map.spawn.x + 0.5, y: map.spawn.y + 0.5 };
}
