import { EXPLORER } from '@signal-lost/shared';
import { blocksSight } from '../collision/index.js';
import { doorAt, tileAt } from '../map/tiles.js';

export function getVisionRadius({ flashlightOn, battery }) {
  return flashlightOn && battery > 0 ? EXPLORER.VISION_RADIUS_LIGHT : EXPLORER.VISION_RADIUS_DARK;
}

// Walks every tile the straight line between two tile centres passes through.
export function hasLineOfSight(map, doorStates, from, to) {
  const nx = Math.abs(to.x - from.x);
  const ny = Math.abs(to.y - from.y);
  const sx = Math.sign(to.x - from.x);
  const sy = Math.sign(to.y - from.y);
  const blocked = (x, y) => blocksSight(map, doorStates, x, y);
  let { x, y } = from;
  let ix = 0;
  let iy = 0;

  while (ix < nx || iy < ny) {
    const side = (1 + 2 * ix) * ny - (1 + 2 * iy) * nx;
    if (side === 0) {
      // Exactly through a corner: no seeing between two diagonal walls.
      if (blocked(x + sx, y) && blocked(x, y + sy)) return false;
      x += sx;
      y += sy;
      ix += 1;
      iy += 1;
    } else if (side < 0) {
      x += sx;
      ix += 1;
    } else {
      y += sy;
      iy += 1;
    }
    if (x === to.x && y === to.y) return true;
    if (blocked(x, y)) return false;
  }
  return true;
}

// The flashlight beam: only when the light works, in the direction the Explorer faces. Without it: a plain circle.
export function getVisionCone({ flashlightOn, battery, facing }) {
  return flashlightOn && battery > 0 && facing ? { facing, halfAngleDeg: EXPLORER.VISION_CONE_HALF_ANGLE_DEG, ambient: EXPLORER.VISION_AMBIENT_RADIUS } : null;
}

const FACING_ANGLE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

// A tile is in the beam when it is close enough to be always seen, or inside the angle the Explorer faces.
function inBeam(dx, dy, cone) {
  const distance = Math.hypot(dx, dy);
  if (distance <= cone.ambient) return true;
  let turn = Math.abs(Math.atan2(dy, dx) - FACING_ANGLE[cone.facing]);
  if (turn > Math.PI) turn = 2 * Math.PI - turn;
  return turn <= (cone.halfAngleDeg * Math.PI) / 180 + 1e-9;
}

export function getVisibleTiles(map, doorStates, position, radius, cone = null) {
  const origin = { x: Math.floor(position.x), y: Math.floor(position.y) };
  const inRange = [];
  for (let y = origin.y - radius; y <= origin.y + radius; y += 1) {
    for (let x = origin.x - radius; x <= origin.x + radius; x += 1) {
      const inside = y >= 0 && y < map.tiles.length && x >= 0 && x < map.tiles[0].length;
      if (inside && Math.hypot(x - origin.x, y - origin.y) <= radius && (!cone || inBeam(x - origin.x, y - origin.y, cone))) inRange.push({ x, y });
    }
  }

  const seen = new Set();
  const key = (x, y) => `${x},${y}`;
  for (const tile of inRange) {
    if (hasLineOfSight(map, doorStates, origin, tile)) seen.add(key(tile.x, tile.y));
  }

  // Show walls that border floor you can see, so room edges have no random gaps.
  const openSeen = new Set([...seen].filter((k) => !blocksSight(map, doorStates, ...k.split(',').map(Number))));
  for (const { x, y } of inRange) {
    if (tileAt(map, x, y) !== 'WALL') continue;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (openSeen.has(key(x + dx, y + dy))) seen.add(key(x, y));
      }
    }
  }

  return inRange.filter((tile) => seen.has(key(tile.x, tile.y)));
}

// Builds only what the Explorer may receive. Never send the map itself.
export function getExplorerView({ map, doorStates = {}, position, radius, cone = null, collectedIds = [] }) {
  const tiles = getVisibleTiles(map, doorStates, position, radius, cone);
  const visible = new Set(tiles.map(({ x, y }) => `${x},${y}`));
  const isVisible = ({ x, y }) => visible.has(`${x},${y}`);
  const collected = new Set(collectedIds);

  const visibleTiles = tiles.map(({ x, y }) => {
    const door = doorAt(map, x, y);
    const type = door ? `DOOR_${doorStates[door.id] ?? door.state}` : tileAt(map, x, y);
    return { x, y, type };
  });
  const visibleObjects = [
    ...map.objects.filter((object) => isVisible(object) && !collected.has(object.id)),
    ...map.doors.filter(isVisible).map((door) => ({ ...door, type: 'DOOR' })),
  ].map(({ id, type, x, y }) => ({ id, type, x, y }));

  return { visibleTiles, visibleObjects };
}
