import { TICK_SECONDS, createDoorStates, facingFor, getExplorerView, getRoomAt, getVisionCone, getVisionRadius, movePlayer, spawnPosition, testMap } from '@signal-lost/game-core';
import { GAME } from '@signal-lost/shared';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useSettings } from '../settings.js';
import { isGameKey, readInput } from './input.js';
import { fadeTiles } from './light.js';
import { renderScene } from './render.js';

export default function Walk() {
  const canvasRef = useRef(null);
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState({ light: true, room: '', fps: 0 });
  const showFps = useSettings((s) => s.showFps);

  useEffect(() => {
    const ctx = canvasRef.current.getContext('2d');
    // Prototype only: door opening arrives in Chat 6, so the plain door starts open.
    const doorStates = { ...createDoorStates(testMap), 'door-manual': 'OPEN' };
    const held = new Set();
    const fade = new Map();
    let position = spawnPosition(testMap);
    let previous = position;
    let facing = 'down';
    let light = true;
    let last = performance.now();
    let owed = 0;
    let frames = 0;
    let since = last;
    let frame;

    const onKeyDown = (event) => {
      if (event.code === 'Escape') {
        pausedRef.current = !pausedRef.current;
        held.clear();
        setPaused(pausedRef.current);
      } else if (event.code === 'KeyF' && !event.repeat && !pausedRef.current) light = !light;
      else if (isGameKey(event.code) && !pausedRef.current) {
        event.preventDefault();
        held.add(event.code);
      }
    };
    const onKeyUp = (event) => held.delete(event.code);
    const onBlur = () => held.clear();

    const loop = (now) => {
      const elapsed = Math.min((now - last) / 1000, 0.25);
      last = now;
      if (!pausedRef.current) owed += elapsed;
      while (owed >= TICK_SECONDS) {
        const input = readInput(held);
        previous = position;
        position = movePlayer({ map: testMap, doorStates, position, ...input }).position;
        facing = facingFor(input.direction, facing);
        owed -= TICK_SECONDS;
      }
      // Blend between the last two ticks so movement looks smooth at 60 fps.
      const a = owed / TICK_SECONDS;
      const shown = { x: previous.x + (position.x - previous.x) * a, y: previous.y + (position.y - previous.y) * a };
      // Draw at a whole multiple of 640x360 that covers the screen, so scaling stays even.
      const canvas = canvasRef.current;
      const scale = Math.max(1, Math.ceil((canvas.clientWidth * window.devicePixelRatio) / GAME.RENDER_WIDTH));
      if (canvas.width !== GAME.RENDER_WIDTH * scale) {
        canvas.width = GAME.RENDER_WIDTH * scale;
        canvas.height = GAME.RENDER_HEIGHT * scale;
      }
      const radius = getVisionRadius({ flashlightOn: light, battery: 100 });
      const cone = getVisionCone({ flashlightOn: light, battery: 100, facing });
      const view = getExplorerView({ map: testMap, doorStates, position, radius, cone });
      const moving = previous.x !== position.x || previous.y !== position.y;
      fadeTiles(fade, view.visibleTiles, elapsed);
      renderScene(ctx, { view, fade, position: shown, camera: shown, scale, radius, facing, beam: Boolean(cone), time: now, step: moving ? Math.floor(now / 110) % 4 : 0 });

      frames += 1;
      const room = testMap.rooms.find((r) => r.id === getRoomAt(testMap, position))?.name ?? 'Doorway';
      if (now - since >= 1000) {
        const fps = Math.round((frames * 1000) / (now - since));
        setHud((h) => ({ ...h, fps }));
        frames = 0;
        since = now;
      }
      setHud((h) => (h.light === light && h.room === room ? h : { ...h, light, room }));
      frame = requestAnimationFrame(loop);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return (
    <main className="screen-flat flex flex-col items-center justify-center p-3">
      <div className="frame">
        <header className="flex justify-between px-3 py-2 font-head text-sm">
          <span className="text-amber">TEST WALK</span>
          <span>{hud.room.toUpperCase()}</span>
          <span className="text-dim">ESC: PAUSE</span>
        </header>
        <div className="relative">
          <canvas ref={canvasRef} className="block aspect-video w-full" aria-label="Facility view" />
          {paused && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-dark/85">
              <h2 className="text-2xl">PAUSED</h2>
              <p>Press Esc to continue</p>
              <Link className="btn" to="/">Quit to menu</Link>
            </div>
          )}
        </div>
        <footer className="flex justify-between px-3 py-2 font-head text-sm">
          <span className={hud.light ? 'text-green' : 'text-amber'}>FLASHLIGHT [F]: {hud.light ? 'ON' : 'OFF'}</span>
          <span className="text-dim">SPRINT [SPACE]</span>
          {showFps && <span>{hud.fps} FPS</span>}
        </footer>
      </div>
    </main>
  );
}
