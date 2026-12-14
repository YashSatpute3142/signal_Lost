// Brightness per tile (0 to 1), so tiles fade instead of popping on and off.
export function fadeTiles(fade, visibleTiles, elapsed, seconds = 0.25) {
  const step = elapsed / seconds;
  const seen = new Set();
  for (const tile of visibleTiles) {
    const key = `${tile.x},${tile.y}`;
    seen.add(key);
    fade.set(key, { tile, level: Math.min(1, (fade.get(key)?.level ?? 0) + step) });
  }
  for (const [key, entry] of fade) {
    if (seen.has(key)) continue;
    entry.level -= step;
    if (entry.level <= 0) fade.delete(key);
  }
  return fade;
}

// A tile corner is only as bright as its darkest neighbour, so edges end in full black.
export function cornerLevel(fade, x, y) {
  const at = (tx, ty) => fade.get(`${tx},${ty}`)?.level ?? 0;
  return Math.min(at(x - 1, y - 1), at(x, y - 1), at(x - 1, y), at(x, y));
}
