import { GAME } from '@signal-lost/shared';
import { explorer as drawExplorer, floor as drawFloor, objects, wall as drawWall } from './art.js';
import { cornerLevel } from './light.js';

const T = GAME.TILE_SIZE;
const OUT = '#070908';
const ANGLE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

const box = (c, color, x, y, w, h) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};

// Every tile looks the same each frame, so each one is painted once into a small canvas and then only copied.
const tileCache = new Map();
function cachedTile(key, paint) {
  let canvas = tileCache.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = T;
    canvas.height = T;
    paint(canvas.getContext('2d'));
    tileCache.set(key, canvas);
    if (tileCache.size > 6000) tileCache.delete(tileCache.keys().next().value);
  }
  return canvas;
}

function drawTile(c, { x, y, type }, px, py, floorBelow) {
  const art = cachedTile(`${type}:${x},${y}:${floorBelow ? 1 : 0}`, (t) => {
    if (type === 'WALL') return drawWall(t, 0, 0, x, y, floorBelow);
    drawFloor(t, 0, 0, x, y);
    if (type === 'OBSTACLE') objects.crate(t, 0, 0);
    if (type.startsWith('DOOR_')) objects.door(t, 0, 0, type === 'DOOR_OPEN', type === 'DOOR_LOCKED');
  });
  c.drawImage(art, px, py);
}

// Things that move or blink get a frame number from the clock; the rest of the art does not change.
const OBJECTS = {
  ACCESS_CARD: (c, x, y, f) => objects.card(c, x, y, f),
  BATTERY: (c, x, y) => objects.battery(c, x, y),
  GENERATOR: (c, x, y, f) => objects.generator(c, x, y, f >> 2),
  TERMINAL: (c, x, y, f) => objects.terminal(c, x, y, f >> 2),
  RESEARCH_DATA: (c, x, y, f) => objects.research(c, x, y, f),
  EXTRACTION: (c, x, y, f) => objects.extraction(c, x, y, f >> 2),
  HAZARD: (c, x, y, f) => objects.hazard(c, x, y, f),
};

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
  ctx.imageSmoothingEnabled = false;
}

let dark;

// Night over the whole picture, with holes cut for the flashlight beam and the little glow around the Explorer.
function drawLight(ctx, { px, py, facing, beam, radius, scale }) {
  const W = GAME.RENDER_WIDTH;
  const H = GAME.RENDER_HEIGHT;
  dark ??= document.createElement('canvas');
  if (dark.width !== ctx.canvas.width) {
    dark.width = ctx.canvas.width;
    dark.height = ctx.canvas.height;
  }
  const d = dark.getContext('2d');
  d.setTransform(scale, 0, 0, scale, 0, 0);
  d.globalCompositeOperation = 'source-over';
  d.clearRect(0, 0, W, H);
  d.fillStyle = 'rgba(7,9,8,0.985)';
  d.fillRect(0, 0, W, H);
  d.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r, a, inner = 4) => {
    const g = d.createRadialGradient(x, y, inner, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = g;
    return g;
  };
  hole(px, py, 1.7 * T, 0.8);
  d.fillRect(px - 1.7 * T, py - 1.7 * T, 3.4 * T, 3.4 * T);
  const R = (radius + 0.5) * T;
  if (beam) {
    const at = ANGLE[facing];
    for (const [half, alpha] of [[0.72, 0.55], [0.56, 0.6], [0.4, 0.6]]) {
      const g = d.createRadialGradient(px, py, 20, px, py, R);
      g.addColorStop(0, `rgba(0,0,0,${alpha})`);
      g.addColorStop(0.65, `rgba(0,0,0,${alpha * 0.8})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = g;
      d.beginPath();
      d.moveTo(px, py);
      d.arc(px, py, R, at - half, at + half);
      d.fill();
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(dark, 0, 0);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (beam) {
    // A warm tint inside the beam, so the light looks like light and not just a hole.
    const at = ANGLE[facing];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const w = ctx.createRadialGradient(px, py, 10, px, py, R);
    w.addColorStop(0, 'rgba(246,213,138,0.13)');
    w.addColorStop(1, 'rgba(246,213,138,0)');
    ctx.fillStyle = w;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, R, at - 0.5, at + 0.5);
    ctx.fill();
    ctx.restore();
  }
}

// Draws only what the view contains (plus tiles still fading out), so it never needs the map.
// facing: 'up' | 'down' | 'left' | 'right'. alarm: 0 to 1, how red the facility is right now.
export function renderScene(ctx, { view, fade, memory, position, camera, radius, facing = 'down', beam = true, step = 0, time = 0, alarm = 0, scale = 1 }) {
  const { RENDER_WIDTH: W, RENDER_HEIGHT: H } = GAME;
  // Snap camera and player to the same screen-pixel grid so they never jitter apart.
  const snap = (v) => Math.round(v * scale) / scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = false;
  const ox = W / 2 - snap(camera.x * T);
  const oy = H / 2 - snap(camera.y * T);
  box(ctx, OUT, 0, 0, W, H);
  const tiles = [...fade.values()].map((entry) => entry.tile);
  const floor = new Set(tiles.filter((t) => t.type !== 'WALL').map((t) => `${t.x},${t.y}`));
  for (const t of tiles) drawTile(ctx, t, ox + t.x * T, oy + t.y * T, floor.has(`${t.x},${t.y + 1}`));
  const frame = Math.floor(time / 170);
  for (const o of view.visibleObjects) OBJECTS[o.type]?.(ctx, ox + o.x * T, oy + o.y * T, frame);
  drawSoftEdges(ctx, fade, ox, oy);
  const px = ox + snap(position.x * T);
  const py = oy + snap(position.y * T);
  drawExplorer(ctx, px, py, facing, step);
  drawLight(ctx, { px, py, facing, beam, radius, scale });
  // Explored places stay barely visible: just enough to remember the way, never the things in them.
  ctx.globalCompositeOperation = 'lighten';
  ctx.globalAlpha = 0.07;
  for (const t of memory?.values() ?? []) {
    const x = ox + t.x * T;
    const y = oy + t.y * T;
    if (x > -T && y > -T && x < W && y < H) drawTile(ctx, t, x, y, false);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  if (alarm > 0) box(ctx, `rgba(196,72,59,${(0.26 * alarm).toFixed(3)})`, 0, 0, W, H);
}

// One camera picture: only the tiles and things the server said this camera sees, in green security-camera light.
export function renderFeed(ctx, { tiles, entities }, camera, time = 0) {
  const size = ctx.canvas.width;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  box(ctx, OUT, 0, 0, size, size);
  const ox = size / 2 - (camera.x + 0.5) * T;
  const oy = size / 2 - (camera.y + 0.5) * T;
  const floor = new Set(tiles.filter((t) => t.type !== 'WALL').map((t) => `${t.x},${t.y}`));
  for (const t of tiles) drawTile(ctx, t, ox + t.x * T, oy + t.y * T, floor.has(`${t.x},${t.y + 1}`));
  const frame = Math.floor(time / 170);
  for (const e of entities) {
    if (e.type === 'EXPLORER') drawExplorer(ctx, ox + e.x * T, oy + e.y * T, 'down', 0);
    else OBJECTS[e.type]?.(ctx, ox + e.x * T, oy + e.y * T, frame);
  }
  box(ctx, 'rgba(143,197,138,0.1)', 0, 0, size, size);
  for (let y = 0; y < size; y += 3) box(ctx, 'rgba(7,9,8,0.28)', 0, y, size, 1);
}
