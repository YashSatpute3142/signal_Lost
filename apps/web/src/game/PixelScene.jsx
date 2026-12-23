import { GAME } from '@signal-lost/shared';
import { useEffect, useRef } from 'react';
import { reducedMotion } from '../settings.js';
import { explorer, floor, objects, operator, wall } from './art.js';

const T = GAME.TILE_SIZE;
const W = GAME.RENDER_WIDTH;
const H = GAME.RENDER_HEIGHT;
const COLS = W / T;
const FLOOR_ROWS = [5, 6, 7, 8];

// The corridor never changes, so it is painted once and then copied every frame.
function corridor() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  for (let y = 0; y < Math.ceil(H / T); y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (FLOOR_ROWS.includes(y)) floor(c, x * T, y * T, x, y);
      else wall(c, x * T, y * T, x, y, y === 4);
    }
  }
  objects.door(c, 18 * T, 4 * T, false, true);
  objects.crate(c, 9 * T, 5 * T);
  objects.crate(c, 10 * T, 5 * T);
  return canvas;
}

// A living picture for the menu: someone walks a dark corridor with a flashlight.
// With "reduce motion" it is one still frame.
export default function PixelScene({ className = '' }) {
  const ref = useRef(null);

  useEffect(() => {
    const c = ref.current.getContext('2d');
    if (!c) return; // no canvas (a test, or a very old browser)
    c.imageSmoothingEnabled = false;
    const still = corridor();
    const night = document.createElement('canvas');
    night.width = W;
    night.height = H;
    const d = night.getContext('2d');
    const calm = reducedMotion();
    const glow = (x, y, r, a) => {
      const g = d.createRadialGradient(x, y, 3, x, y, r);
      g.addColorStop(0, `rgba(0,0,0,${a})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = g;
      d.fillRect(x - r, y - r, r * 2, r * 2);
    };

    let frame;
    let last = 0;
    const draw = (now) => {
      frame = requestAnimationFrame(draw);
      if (document.hidden || now - last < 33) return; // 30 pictures a second is plenty, and a hidden tab draws nothing
      last = now;
      const t = calm ? 6000 : now;
      const lap = (t / 1000) % 24; // the walk repeats every 24 seconds
      const going = lap < 12;
      const px = 70 + (going ? lap : 24 - lap) * 36;
      const walking = !calm;
      const step = walking ? Math.floor(t / 110) % 4 : 0;
      const face = going ? 'right' : 'left';
      const f = Math.floor(t / 170);
      const alarm = !calm && lap > 9 && lap < 12 ? 0.55 + 0.45 * Math.sin(t / 150) : 0;

      c.drawImage(still, 0, 0);
      objects.terminal(c, 3 * T, 5 * T, f >> 2);
      objects.generator(c, 15 * T, 5 * T, f >> 2);
      objects.hazard(c, 13 * T, 8 * T, f);
      objects.battery(c, 6 * T, 8 * T);
      explorer(c, px, 7 * T + 8, face, step);

      d.globalCompositeOperation = 'source-over';
      d.clearRect(0, 0, W, H);
      d.fillStyle = 'rgba(7,9,8,0.97)';
      d.fillRect(0, 0, W, H);
      d.globalCompositeOperation = 'destination-out';
      const flicker = calm || Math.sin(t / 61) * Math.sin(t / 23) > -0.8 ? 1 : 0.35;
      glow(px, 7 * T, 52, 0.8);
      const at = going ? 0 : Math.PI;
      for (const [half, a] of [[0.7, 0.5], [0.52, 0.6], [0.36, 0.6]]) {
        const g = d.createRadialGradient(px, 7 * T, 16, px, 7 * T, 190);
        g.addColorStop(0, `rgba(0,0,0,${a})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        d.fillStyle = g;
        d.beginPath();
        d.moveTo(px, 7 * T);
        d.arc(px, 7 * T, 190, at - half, at + half);
        d.fill();
      }
      glow(4 * T, 5.5 * T, 70, 0.55 * flicker); // the terminal screen
      glow(9.5 * T, 4 * T, 90, 0.4 * flicker); // a tired ceiling lamp
      glow(15.8 * T, 6 * T, 50, 0.35);
      c.drawImage(night, 0, 0);
      if (alarm) {
        c.fillStyle = `rgba(196,72,59,${0.24 * alarm})`;
        c.fillRect(0, 0, W, H);
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={ref} width={W} height={H} className={`pixel ${className}`} role="img" aria-label="A pixel-art picture of an explorer walking a dark facility corridor with a flashlight" />;
}

// A small pixel portrait for the lobby.
export function Portrait({ kind, lit = true }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 64, 64);
    if (kind === 'EXPLORER') explorer(c, 32, 44, 'down', 0);
    else operator(c, 34, 40, lit ? 1 : 0);
  }, [kind, lit]);
  return <canvas ref={ref} width={64} height={64} className="pixel size-24 border-2 border-metal bg-dark" aria-hidden="true" />;
}
