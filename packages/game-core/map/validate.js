import { DoorState, EXPLORER } from '@signal-lost/shared';
import { ObjectType, TILE_CHARS, doorAt, tileAt } from './tiles.js';

const REQUIRED_COUNTS = {
  [ObjectType.GENERATOR]: 1,
  [ObjectType.EXTRACTION]: 1,
  [ObjectType.BATTERY]: EXPLORER.SPARE_BATTERY_COUNT,
};
// At least this many. A facility may have more access cards, research samples and terminals.
const MINIMUM_COUNTS = {
  [ObjectType.ACCESS_CARD]: 1,
  [ObjectType.RESEARCH_DATA]: 1,
};
// The card that opens a locked door, unless the door names another one with `requires`.
export const DEFAULT_CARD = 'access-card';
export const cardFor = (door) => door.requires ?? DEFAULT_CARD;

const isWhole = (...values) => values.every(Number.isInteger);
const isObject = (value) => value !== null && typeof value === 'object';

function checkShape(map) {
  if (!isObject(map)) return ['Map must be an object'];
  const errors = [];
  if (typeof map.id !== 'string' || !map.id) errors.push('id is required');
  if (typeof map.name !== 'string' || !map.name) errors.push('name is required');
  if (!Number.isInteger(map.version) || map.version < 1) errors.push('version must be a positive whole number');
  for (const key of ['tiles', 'rooms', 'doors', 'objects', 'cameras']) {
    if (!Array.isArray(map[key])) errors.push(`${key} must be a list`);
    else if (key !== 'tiles' && !map[key].every(isObject)) errors.push(`${key} must contain objects`);
  }
  if (!isObject(map.spawn)) errors.push('spawn is required');
  return errors;
}

function checkGrid({ tiles }) {
  if (tiles.length < 3 || !tiles.every((row) => typeof row === 'string' && row.length >= 3)) {
    return ['tiles needs at least 3 rows of at least 3 characters'];
  }
  const errors = [];
  const width = tiles[0].length;
  tiles.forEach((row, y) => {
    if (row.length !== width) errors.push(`Row ${y} has a different length`);
    if ([...row].some((char) => !Object.hasOwn(TILE_CHARS, char))) errors.push(`Row ${y} has an unknown tile`);
    const border = y === 0 || y === tiles.length - 1 ? row : row[0] + row[row.length - 1];
    if ([...border].some((char) => char !== '#')) errors.push(`Row ${y}: the map edge must be wall`);
  });
  return errors;
}

// Flood fill from the spawn. passDoor decides which doors can be walked through.
function reachableFrom(map, passDoor) {
  const seen = new Set();
  const queue = [map.spawn];
  while (queue.length > 0) {
    const { x, y } = queue.pop();
    const door = doorAt(map, x, y);
    if (seen.has(`${x},${y}`) || tileAt(map, x, y) !== 'FLOOR' || (door && !passDoor(door))) continue;
    seen.add(`${x},${y}`);
    queue.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
  return seen;
}

// Returns a list of problems. An empty list means the map is valid.
export function validateMap(map) {
  const shapeErrors = checkShape(map);
  if (shapeErrors.length > 0) return shapeErrors;
  const errors = checkGrid(map);
  if (errors.length > 0) return errors;

  const onFloor = (item) => isWhole(item.x, item.y) && tileAt(map, item.x, item.y) === 'FLOOR';
  const ids = new Set();
  for (const item of [...map.rooms, ...map.doors, ...map.objects, ...map.cameras]) {
    if (typeof item.id !== 'string' || !item.id) errors.push('Every room, door, object and camera needs an id');
    else if (ids.has(item.id)) errors.push(`Duplicate id: ${item.id}`);
    ids.add(item.id);
  }

  if (!onFloor(map.spawn) || doorAt(map, map.spawn.x, map.spawn.y)) errors.push('spawn must be on open floor');

  const used = new Set();
  for (const item of [...map.doors, ...map.objects]) {
    if (!onFloor(item)) errors.push(`${item.id} is not on floor`);
    const spot = `${item.x},${item.y}`;
    if (used.has(spot)) errors.push(`${item.id} overlaps another door or object`);
    used.add(spot);
  }

  for (const door of map.doors) {
    const wall = (dx, dy) => tileAt(map, door.x + dx, door.y + dy) === 'WALL';
    const upright = wall(0, -1) && wall(0, 1) && !wall(-1, 0) && !wall(1, 0);
    const flat = wall(-1, 0) && wall(1, 0) && !wall(0, -1) && !wall(0, 1);
    if (!upright && !flat) errors.push(`${door.id} is not in a doorway`);
    if (!Object.values(DoorState).includes(door.state)) errors.push(`${door.id} has an unknown state`);
    if (door.state === DoorState.LOCKED && door.electronic !== true) errors.push(`${door.id} is locked but not electronic`);
  }

  for (const object of map.objects) {
    if (!Object.values(ObjectType).includes(object.type)) errors.push(`${object.id} has an unknown type`);
  }
  for (const [type, count] of Object.entries(REQUIRED_COUNTS)) {
    const found = map.objects.filter((object) => object.type === type).length;
    if (found !== count) errors.push(`Expected ${count} of ${type}, found ${found}`);
  }

  for (const [type, count] of Object.entries(MINIMUM_COUNTS)) {
    const found = map.objects.filter((object) => object.type === type).length;
    if (found < count) errors.push(`Expected at least ${count} of ${type}, found ${found}`);
  }
  const cards = new Set(map.objects.filter((o) => o.type === ObjectType.ACCESS_CARD).map((o) => o.id));
  for (const door of map.doors.filter((d) => d.state === DoorState.LOCKED)) {
    if (!cards.has(cardFor(door))) errors.push(`${door.id} needs a card that is not on the map: ${cardFor(door)}`);
  }

  map.rooms.forEach((room, i) => {
    const { x, y, w, h } = room;
    if (!isWhole(x, y, w, h) || w < 1 || h < 1 || x < 0 || y < 0 || x + w > map.tiles[0].length || y + h > map.tiles.length) {
      errors.push(`Room ${room.id} is outside the map`);
    }
    if (map.rooms.slice(i + 1).some((r) => x < r.x + r.w && r.x < x + w && y < r.y + r.h && r.y < y + h)) {
      errors.push(`Room ${room.id} overlaps another room`);
    }
  });

  for (const camera of map.cameras) {
    if (!onFloor(camera)) errors.push(`${camera.id} is not on floor`);
    if (!Number.isInteger(camera.radius) || camera.radius < 1) errors.push(`${camera.id} needs a radius`);
  }

  const everywhere = reachableFrom(map, () => true);
  for (const object of map.objects) {
    if (!everywhere.has(`${object.x},${object.y}`)) errors.push(`${object.id} cannot be reached`);
  }
  // A card is fair if it can be reached with the doors that are open, or that the cards found so far unlock.
  const found = new Set();
  for (let changed = true; changed;) {
    changed = false;
    const reach = reachableFrom(map, (door) => door.state !== DoorState.LOCKED || found.has(cardFor(door)));
    for (const card of map.objects.filter((object) => object.type === ObjectType.ACCESS_CARD)) {
      if (!found.has(card.id) && reach.has(`${card.x},${card.y}`)) {
        found.add(card.id);
        changed = true;
      }
    }
  }
  for (const card of cards) if (!found.has(card)) errors.push(`The card ${card} is behind a locked door that it has to open itself`);

  return errors;
}

export function loadMap(map) {
  const errors = validateMap(map);
  if (errors.length > 0) throw new Error(`Invalid map:\n${errors.join('\n')}`);
  return map;
}
