import { GAME } from '@signal-lost/shared';
import { cornerLevel } from './light.js';

const T = GAME.TILE_SIZE;
const OUT = '#070908';

const box = (c, color, x, y, w, h) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
// A block with a 1px dark outline and a light top edge.
const solid = (c, color, x, y, w, h, top) => {
  box(c, OUT, x - 1, y - 1, w + 2, h + 2);
  box(c, color, x, y, w, h);
  if (top) box(c, top, x, y, w, 2);
};

function drawTile(c, { x, y, type }, px, py, floorBelow) {
  if (type === 'WALL') {
    box(c, '#2f3a33', px, py, T, T);
    box(c, '#56665b', px, py, T, 2);
    if (floorBelow) {
      box(c, '#171d19', px, py + 18, T, 14);
      box(c, '#7d8c80', px, py + 17, T, 1);
      box(c, '#202823', px + 15, py + 20, 2, 10);
    }
    return;
  }
  box(c, '#202823', px, py, T, T);
  box(c, '#171d19', px, py + T - 1, T, 1);
  box(c, '#171d19', px + T - 1, py, 1, T);
  if ((((x * 374761393) ^ (y * 668265263)) >>> 3) % 7 === 0) for (let i = 8; i < 24; i += 5) box(c, '#0e1210', px + 7, py + i, 18, 2);
  else for (const [rx, ry] of [[3, 3], [27, 3], [3, 27], [27, 27]]) box(c, '#2f3a33', px + rx, py + ry, 2, 2);
  if (type === 'OBSTACLE') {
    solid(c, '#8a621f', px + 4, py + 4, 24, 24, '#e8ac45');
    box(c, OUT, px + 4, py + 15, 24, 2);
    box(c, OUT, px + 15, py + 4, 2, 24);
  }
  if (type.startsWith('DOOR_')) {
    if (type === 'DOOR_OPEN') {
      solid(c, '#56665b', px + 1, py, 5, T);
      solid(c, '#56665b', px + 26, py, 5, T);
      return;
    }
    const locked = type === 'DOOR_LOCKED';
    solid(c, '#56665b', px + 8, py, 16, T, '#a9b7a8');
    box(c, locked ? '#c4483b' : '#8fc58a', px + 11, py + 12, 10, 8);
    if (locked) box(c, OUT, px + 14, py + 14, 4, 4); // lock mark, not colour alone
  }
}

const OBJECTS = {
  ACCESS_CARD: (c, x, y) => { solid(c, '#d5e0d2', x + 9, y + 12, 14, 9); box(c, '#c4483b', x + 9, y + 14, 14, 2); },
  BATTERY: (c, x, y) => { solid(c, '#3f6b47', x + 12, y + 10, 8, 14, '#8fc58a'); box(c, '#a9b7a8', x + 14, y + 7, 4, 2); },
  GENERATOR: (c, x, y) => { solid(c, '#56665b', x + 3, y + 8, 26, 19, '#a9b7a8'); box(c, OUT, x + 7, y + 13, 12, 9); box(c, '#e8ac45', x + 22, y + 13, 4, 4); },
  TERMINAL: (c, x, y) => { solid(c, '#2f3a33', x + 6, y + 6, 20, 16, '#7d8c80'); box(c, '#8fc58a', x + 9, y + 10, 12, 2); box(c, '#3f6b47', x + 9, y + 15, 8, 2); solid(c, '#56665b', x + 10, y + 24, 12, 4); },
  RESEARCH_DATA: (c, x, y) => { solid(c, '#2c5780', x + 9, y + 9, 14, 16, '#8fb6d6'); box(c, '#d5e0d2', x + 12, y + 14, 8, 5); },
  EXTRACTION: (c, x, y) => { c.strokeStyle = '#8fc58a'; c.lineWidth = 2; c.strokeRect(x + 3, y + 3, 26, 26); box(c, '#8fc58a', x + 14, y + 9, 4, 14); box(c, '#8fc58a', x + 10, y + 13, 12, 4); },
  HAZARD: (c, x, y) => { for (const [a, b] of [[16, 6], [13, 11], [10, 16], [17, 16], [14, 21], [11, 25]]) box(c, '#f6d58a', x + a, y + b, 5, 5); },
};

function drawExplorer(c, x, y, facing, step) {
  box(c, 'rgba(0,0,0,0.5)', x - 9, y + 9, 18, 4);
  solid(c, '#2c5780', x - 6, y + 6, 4, 6 - step * 2);
  solid(c, '#2c5780', x + 2, y + 6, 4, 4 + step * 2);
  solid(c, '#8a621f', x - 8, y - 4, 16, 11, '#e8ac45');
  solid(c, '#d9a27c', x - 6, y - 14, 12, 9);
  box(c, '#6e4a37', x - 6, y - 14, 12, facing.y < 0 ? 9 : 3);
  if (facing.y >= 0) {
    if (facing.x <= 0) box(c, OUT, x - 4, y - 9, 2, 2);
    if (facing.x >= 0) box(c, OUT, x + 2, y - 9, 2, 2);
  }
}

let mask;

// One mask pixel per tile corner. Stretching it with smoothing blends the dark between corners.
function drawSoftEdges(ctx, fade, ox, oy) {
  const tiles = [...fade.values()].map((entry) => entry.tile);
  if (!tiles.length) return;
  const xs = tiles.map((t) => t.x);
  const ys = tiles.map((t) => t.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  mask ??= document.createElement('canvas');
  mask.width = Math.max(...xs) - x0 + 2;
  mask.height = Math.max(...ys) - y0 + 2;
  const m = mask.getContext('2d');
  for (let y = 0; y < mask.height; y += 1) {
    for (let x = 0; x < mask.width; x += 1) box(m, `rgba(7,9,8,${1 - cornerLevel(fade, x0 + x, y0 + y)})`, x, y, 1, 1);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(mask, ox + (x0 - 0.5) * T, oy + (y0 - 0.5) * T, mask.width * T, mask.height * T);
}

// Draws only what the view contains (plus tiles still fading out), so it never needs the map.
export function renderScene(ctx, { view, fade, memory, position, camera, radius, facing, step, scale = 1 }) {
  const { RENDER_WIDTH: W, RENDER_HEIGHT: H } = GAME;
  // Snap camera and player to the same screen-pixel grid so they never jitter apart.
  const snap = (v) => Math.round(v * scale) / scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const ox = W / 2 - snap(camera.x * T);
  const oy = H / 2 - snap(camera.y * T);
  box(ctx, OUT, 0, 0, W, H);
  const tiles = [...fade.values()].map((entry) => entry.tile);
  const floor = new Set(tiles.filter((t) => t.type !== 'WALL').map((t) => `${t.x},${t.y}`));
  for (const t of tiles) drawTile(ctx, t, ox + t.x * T, oy + t.y * T, floor.has(`${t.x},${t.y + 1}`));
  for (const o of view.visibleObjects) OBJECTS[o.type]?.(ctx, ox + o.x * T, oy + o.y * T);
  drawSoftEdges(ctx, fade, ox, oy);
  const px = ox + snap(position.x * T);
  const py = oy + snap(position.y * T);
  drawExplorer(ctx, px, py, facing, step);
  const light = ctx.createRadialGradient(px, py, T * 0.8, px, py, (radius + 0.7) * T);
  light.addColorStop(0, 'rgba(7,9,8,0)');
  light.addColorStop(0.6, 'rgba(7,9,8,0.2)');
  light.addColorStop(1, 'rgba(7,9,8,0.97)');
  box(ctx, light, 0, 0, W, H);
  // Explored places stay faintly visible. "lighten" never darkens what the flashlight shows.
  ctx.globalCompositeOperation = 'lighten';
  ctx.globalAlpha = 0.6;
  for (const t of memory?.values() ?? []) {
    const x = ox + t.x * T;
    const y = oy + t.y * T;
    if (x > -T && y > -T && x < W && y < H) drawTile(ctx, t, x, y, false);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

// One camera picture: only the tiles and things the server said this camera sees.
export function renderFeed(ctx, { tiles, entities }, camera) {
  const size = ctx.canvas.width;
  box(ctx, OUT, 0, 0, size, size);
  const ox = size / 2 - (camera.x + 0.5) * T;
  const oy = size / 2 - (camera.y + 0.5) * T;
  const floor = new Set(tiles.filter((t) => t.type !== 'WALL').map((t) => `${t.x},${t.y}`));
  for (const t of tiles) drawTile(ctx, t, ox + t.x * T, oy + t.y * T, floor.has(`${t.x},${t.y + 1}`));
  for (const e of entities) {
    if (e.type === 'EXPLORER') drawExplorer(ctx, ox + e.x * T, oy + e.y * T, { x: 0, y: 1 }, 0);
    else OBJECTS[e.type]?.(ctx, ox + e.x * T, oy + e.y * T);
  }
}
