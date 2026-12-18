import { TICK_SECONDS, getVisionRadius, movePlayer } from '@signal-lost/game-core';
import { EVENTS, GAME, PlayerRole } from '@signal-lost/shared';
import { useEffect, useRef, useState } from 'react';
import { isGameKey, readInput } from '../../game/input.js';
import { buildKnownMap } from '../../game/known-map.js';
import { fadeTiles } from '../../game/light.js';
import { Header, Overlay, subscribe, useHold } from '../../game/match-ui.jsx';
import { createPredictor } from '../../game/prediction.js';
import { renderScene } from '../../game/render.js';
import RadioPanel from '../radio/RadioPanel.jsx';
import { send, sendInput, useSession } from '../../socket/session.js';
import { useSettings } from '../../settings.js';
import { findAction } from './actions.js';

function Meter({ label, value, color }) {
  return (
    <div>
      <div className="flex justify-between font-head"><span className="text-amber">{label}</span><span>{Math.round(value)}</span></div>
      <div className="h-3 border-2 border-metal bg-dark" role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full ${color}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export default function ExplorerScreen() {
  const canvasRef = useRef(null);
  const hold = useHold();
  const heldRef = useRef(false);
  heldRef.current = hold.held;
  const showFps = useSettings((s) => s.showFps);
  const [hud, setHud] = useState({ ping: 0, health: 100, light: true, ready: false, battery: 100, card: false, room: null, rooms: [], action: null });
  const actionRef = useRef(null);
  const error = useSession((s) => s.error);

  useEffect(() => {
    const ctx = canvasRef.current.getContext('2d');
    const keys = new Set();
    const fade = new Map();
    const memory = new Map(); // explored tiles, as last seen
    let info = { card: false, room: null, rooms: [] };
    const predictor = createPredictor();
    const sentAt = new Map();
    let known = buildKnownMap([], []);
    let view = { visibleTiles: [], visibleObjects: [] };
    let light = true;
    let battery = 100;
    let ping = 0;
    let health = 100;
    let ready = false;
    let previous = null;
    let shown = null;
    let offset = { x: 0, y: 0 }; // a correction that fades away instead of a visible jump
    let facing = { x: 0, y: 1 };
    let last = performance.now();
    let owed = 0;
    let lastHud = 0;
    let frame;

    // The same movement rules the server uses, run on the part of the map the server showed us.
    const move = (position, input) => movePlayer({ map: known.map, doorStates: known.doorStates, position, ...input }).position;

    const apply = (kind, data) => {
      if (data.role && data.role !== PlayerRole.EXPLORER) return;
      known = buildKnownMap(data.visibleTiles, data.visibleObjects);
      view = { visibleTiles: data.visibleTiles, visibleObjects: data.visibleObjects };
      light = data.flashlight;
      battery = data.battery;
      health = data.health;
      if (data.exploredTiles) memory.clear();
      for (const tile of [...(data.exploredTiles ?? []), ...data.visibleTiles]) memory.set(`${tile.x},${tile.y}`, tile);
      info = {
        card: data.inventory.includes('access-card'),
        room: data.discoveredRooms.find((r) => r.id === data.roomId)?.name ?? null,
        rooms: data.discoveredRooms,
      };
      if (kind === 'restored' || !ready) {
        predictor.reset(data);
        sentAt.clear();
        previous = { ...data.position };
        shown = { ...data.position };
        offset = { x: 0, y: 0 };
        ready = true;
        return;
      }
      const error = predictor.reconcile(data, move);
      if (error > 0.02) offset = error < 1.5 && shown ? { x: shown.x - predictor.position.x, y: shown.y - predictor.position.y } : { x: 0, y: 0 };
      const sent = sentAt.get(data.sequence);
      if (sent) ping = Math.round(performance.now() - sent);
      for (const sequence of sentAt.keys()) if (sequence <= data.sequence) sentAt.delete(sequence);
    };
    const unsubscribe = subscribe(apply);

    const onKeyDown = (event) => {
      if (event.target.tagName === 'INPUT') return keys.clear(); // typing must not move
      if (event.code === 'KeyF' && !event.repeat && ready && !heldRef.current) send(EVENTS.PLAYER_FLASHLIGHT, { on: !light });
      else if (event.code === 'KeyE' && !event.repeat && !heldRef.current && actionRef.current) {
        const { id, event: command } = actionRef.current;
        send(command, command === EVENTS.DOOR_UNLOCK_REQUEST ? { doorId: id } : { objectId: id });
      } else if (isGameKey(event.code)) {
        event.preventDefault();
        keys.add(event.code);
      }
    };
    const onKeyUp = (event) => keys.delete(event.code);
    const onBlur = () => keys.clear();

    const loop = (now) => {
      const elapsed = Math.min((now - last) / 1000, 0.25);
      last = now;
      if (ready && !heldRef.current) owed += elapsed;
      else owed = 0;
      while (owed >= TICK_SECONDS) {
        previous = predictor.position;
        const input = readInput(keys);
        if (input.direction.x || input.direction.y) {
          const entry = predictor.push(input, move);
          sentAt.set(entry.sequence, performance.now());
          sendInput({ sequence: entry.sequence, direction: input.direction, sprint: input.sprint });
          facing = input.direction;
        }
        owed -= TICK_SECONDS;
      }
      offset = { x: offset.x * Math.exp(-elapsed / 0.08), y: offset.y * Math.exp(-elapsed / 0.08) };

      const canvas = canvasRef.current;
      const scale = Math.max(1, Math.ceil((canvas.clientWidth * window.devicePixelRatio) / GAME.RENDER_WIDTH));
      if (canvas.width !== GAME.RENDER_WIDTH * scale) {
        canvas.width = GAME.RENDER_WIDTH * scale;
        canvas.height = GAME.RENDER_HEIGHT * scale;
      }
      if (ready) {
        const current = predictor.position;
        const a = owed / TICK_SECONDS;
        shown = { x: previous.x + (current.x - previous.x) * a + offset.x, y: previous.y + (current.y - previous.y) * a + offset.y };
        const radius = getVisionRadius({ flashlightOn: light, battery });
        fadeTiles(fade, view.visibleTiles, elapsed);
        const walking = previous.x !== current.x || previous.y !== current.y;
        renderScene(ctx, { view, fade, memory, position: shown, camera: shown, scale, radius, facing, step: walking ? Math.floor(now / 130) % 2 : 0 });
      }
      if (now - lastHud > 250) {
        lastHud = now;
        actionRef.current = ready ? findAction(view, predictor.position) : null;
        const next = { ping, health, light, battery, ready, ...info, action: actionRef.current?.label ?? null };
        setHud((h) => (Object.keys(next).every((k) => h[k] === next[k] || (k === 'rooms' && h.rooms.length === next.rooms.length)) ? h : next));
      }
      frame = requestAnimationFrame(loop);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    frame = requestAnimationFrame(loop);
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-3">
      <div className="w-full max-w-[1280px] border-2 border-metal bg-panel">
        <Header role="EXPLORER">{hud.room ?? 'Unmarked passage'}</Header>
        <div className="grid border-y-2 border-metal lg:grid-cols-[1fr_15rem]">
          <div className="relative self-center">
            <canvas ref={canvasRef} className="block aspect-video w-full" aria-label="Facility view" />
            {hud.action && !hold.held && <p className="absolute bottom-3 left-1/2 -translate-x-1/2 border-2 border-amber bg-dark px-3 py-1 font-head text-sm whitespace-nowrap text-amber">[E] {hud.action}</p>}
            {!hud.ready && !hold.held && <Overlay title="CONNECTING">Waiting for the facility…</Overlay>}
            {hold.held && <Overlay title={hold.title}>{hold.text}</Overlay>}
          </div>
          <aside className="flex flex-col gap-4 border-metal p-3 text-sm max-lg:border-t-2 lg:border-l-2">
            <Meter label="Health" value={hud.health} color={hud.health > 50 ? 'bg-green' : 'bg-[#c4483b]'} />
            <Meter label="Battery" value={hud.battery} color="bg-amber" />
            <div>
              <h2 className="text-sm">Carrying</h2>
              <p className={hud.card ? 'text-green' : 'text-dim'}>{hud.card ? 'Access card' : 'Nothing'}</p>
            </div>
            <div>
              <h2 className="text-sm">Rooms found</h2>
              <ul>{hud.rooms.map((r) => <li key={r.id} className={r.name === hud.room ? 'text-amber' : ''}>{r.name === hud.room ? '> ' : ''}{r.name}</li>)}</ul>
            </div>
            <p role="status" className="mt-auto text-amber">{error}</p>
          </aside>
        </div>
        <RadioPanel role="EXPLORER" held={hold.held} />
        <footer className="flex flex-wrap justify-between gap-2 px-3 py-2 font-head text-sm">
          <span className={hud.light ? 'text-green' : 'text-amber'}>FLASHLIGHT [F]: {hud.light ? 'ON' : 'OFF'}</span>
          <span className="text-dim">MOVE [WASD] SPRINT [SPACE] USE [E]</span>
          {showFps && <span>{hud.ping} MS</span>}
        </footer>
      </div>
    </main>
  );
}
