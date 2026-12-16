// The Explorer's client never has the map. For movement prediction it builds a tiny map
// out of the tiles the server just sent: the same shape game-core expects, but sparse.
// Any tile that was not sent counts as wall, so prediction can never walk into the unknown.
const CHARS = { WALL: '#', FLOOR: '.', OBSTACLE: 'o' };

export function buildKnownMap(visibleTiles, visibleObjects = []) {
  const tiles = {};
  const doors = [];
  const doorStates = {};
  const doorIds = new Map(visibleObjects.filter((o) => o.type === 'DOOR').map((o) => [`${o.x},${o.y}`, o.id]));

  for (const { x, y, type } of visibleTiles) {
    const isDoor = type.startsWith('DOOR_');
    (tiles[y] ??= {})[x] = isDoor ? '.' : (CHARS[type] ?? '#');
    if (isDoor) {
      const id = doorIds.get(`${x},${y}`) ?? `door-${x}-${y}`;
      const state = type.slice('DOOR_'.length);
      doors.push({ id, x, y, state });
      doorStates[id] = state;
    }
  }
  return { map: { tiles, doors }, doorStates };
}
