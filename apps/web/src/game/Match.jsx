import { TICK_SECONDS, getVisionRadius, movePlayer } from '@signal-lost/game-core';
import { EVENTS, GAME, PlayerRole } from '@signal-lost/shared';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { clearEnded, live, send, sendInput, useSession } from '../socket/session.js';
import { useSettings } from '../settings.js';
import { isGameKey, readInput } from './input.js';
import { buildKnownMap } from './known-map.js';
import { fadeTiles } from './light.js';
import { createPredictor } from './prediction.js';
import { renderScene } from './render.js';

const Page = ({ children }) => <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 p-6">{children}</main>;

function Header({ role, children }) {
  const [sure, setSure] = useState(false);
  return (
    <header className="flex items-center justify-between gap-3 px-3 py-2 font-head text-sm">
      <span className="text-amber">{role}</span>
      <span className="text-dim">{children}</span>
      {sure ? (
        <span>
          Leave? <button className="text-amber hover:underline" onClick={() => send(EVENTS.ROOM_LEAVE)}>[YES]</button>{' '}
          <button className="hover:text-amber" onClick={() => setSure(false)}>[NO]</button>
        </span>
      ) : (
        <button className="hover:text-amber" onClick={() => setSure(true)}>[LEAVE MATCH]</button>
      )}
    </header>
  );
}

function Overlay({ title, children }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-dark/85 p-4 text-center" role="status">
      <h2 className="text-2xl">{title}</h2>
      <p>{children}</p>
    </div>
  );
}

// Why the match is not moving right now, if it is not.
function useHold() {
  const { connected, matchRoom, user } = useSession();
  if (!connected) return { held: true, title: 'RECONNECTING', text: 'Lost the connection to the server. Trying again…' };
  const away = matchRoom?.players.find((p) => !p.connected && p.userId !== user?.id);
  if (away) return { held: true, title: 'PAUSED', text: `${away.username} (${away.role}) disconnected. They have ${GAME.RECONNECT_GRACE_MS / 1000} seconds to come back.` };
  return { held: false };
}

// Plays the snapshot that was already waiting, then every later one.
function subscribe(apply) {
  if (live.restored) apply('restored', live.restored);
  if (live.latest) apply('state', live.latest);
  live.listener = apply;
  return () => { if (live.listener === apply) live.listener = null; };
}

function ExplorerScreen() {
  const canvasRef = useRef(null);
  const hold = useHold();
  const heldRef = useRef(false);
  heldRef.current = hold.held;
  const showFps = useSettings((s) => s.showFps);
  const [hud, setHud] = useState({ ping: 0, health: 100, light: true, ready: false });

  useEffect(() => {
    const ctx = canvasRef.current.getContext('2d');
    const keys = new Set();
    const fade = new Map();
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
      if (event.code === 'KeyF' && !event.repeat && ready && !heldRef.current) send(EVENTS.PLAYER_FLASHLIGHT, { on: !light });
      else if (isGameKey(event.code)) {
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
        renderScene(ctx, { view, fade, position: shown, camera: shown, scale, radius, facing, step: walking ? Math.floor(now / 130) % 2 : 0 });
      }
      if (now - lastHud > 250) {
        lastHud = now;
        setHud((h) => (h.ping === ping && h.health === health && h.light === light && h.ready === ready ? h : { ping, health, light, ready }));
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
        <Header role="EXPLORER">HEALTH {hud.health}</Header>
        <div className="relative">
          <canvas ref={canvasRef} className="block aspect-video w-full" aria-label="Facility view" />
          {!hud.ready && !hold.held && <Overlay title="CONNECTING">Waiting for the facility…</Overlay>}
          {hold.held && <Overlay title={hold.title}>{hold.text}</Overlay>}
        </div>
        <footer className="flex justify-between px-3 py-2 font-head text-sm">
          <span className={hud.light ? 'text-green' : 'text-amber'}>FLASHLIGHT [F]: {hud.light ? 'ON' : 'OFF'}</span>
          <span className="text-dim">MOVE [WASD] SPRINT [SPACE]</span>
          {showFps && <span>{hud.ping} MS</span>}
        </footer>
      </div>
    </main>
  );
}

const TILE = 24;
const COLORS = { WALL: '#2f3a33', FLOOR: '#202823', OBSTACLE: '#8a621f' };
const DOOR_COLORS = { LOCKED: '#c4483b', CLOSED: '#e8ac45', OPEN: '#8fc58a' };

// Temporary Operator screen: proves both players see the same match. The real map view is Chat 6.
function OperatorScreen() {
  const canvasRef = useRef(null);
  const hold = useHold();
  const [info, setInfo] = useState(null);

  useEffect(() => {
    const ctx = canvasRef.current.getContext('2d');
    let background = null;
    let target = null;
    let shown = null;
    let lastInfo = 0;
    let frame;

    const buildBackground = (map) => {
      background = document.createElement('canvas');
      background.width = map.tiles[0].length * TILE;
      background.height = map.tiles.length * TILE;
      const b = background.getContext('2d');
      map.tiles.forEach((row, y) => [...row].forEach((char, x) => {
        b.fillStyle = COLORS[char === '#' ? 'WALL' : char === 'o' ? 'OBSTACLE' : 'FLOOR'];
        b.fillRect(x * TILE, y * TILE, TILE, TILE);
      }));
      for (const door of map.doors) {
        b.fillStyle = DOOR_COLORS[door.state] ?? DOOR_COLORS.CLOSED;
        b.fillRect(door.x * TILE + 1, door.y * TILE + 1, TILE - 2, TILE - 2);
      }
      canvasRef.current.width = background.width;
      canvasRef.current.height = background.height;
    };

    const apply = (kind, data) => {
      if (kind === 'restored' && data.map) buildBackground(data.map);
      if (data.explorer) {
        target = data.explorer.position;
        shown ??= { ...target };
        // The readout changes at most 4 times a second; the dot itself moves every frame.
        if (kind === 'restored' || performance.now() - lastInfo > 250) {
          lastInfo = performance.now();
          setInfo({ ...data.explorer, tick: data.tick, signal: data.signal });
        }
      }
    };
    const unsubscribe = subscribe(apply);

    const loop = () => {
      if (background && shown) {
        shown.x += (target.x - shown.x) * 0.4;
        shown.y += (target.y - shown.y) * 0.4;
        ctx.drawImage(background, 0, 0);
        ctx.fillStyle = '#d5e0d2';
        ctx.fillRect(shown.x * TILE - 5, shown.y * TILE - 5, 10, 10);
        ctx.strokeStyle = '#070908';
        ctx.lineWidth = 2;
        ctx.strokeRect(shown.x * TILE - 6, shown.y * TILE - 6, 12, 12);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => { unsubscribe(); cancelAnimationFrame(frame); };
  }, []);

  const roomName = info?.roomId ? (live.restored?.map?.rooms ?? []).find((r) => r.id === info.roomId)?.name : null;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-3">
      <div className="w-full max-w-[1280px] border-2 border-metal bg-panel">
        <Header role="OPERATOR">TEMPORARY VIEW · THE FULL OPERATOR MAP COMES IN CHAT 6</Header>
        <div className="relative flex justify-center bg-dark p-3">
          <canvas ref={canvasRef} className="w-full max-w-[936px]" style={{ imageRendering: 'pixelated' }} aria-label="Facility layout with the Explorer" />
          {hold.held && <Overlay title={hold.title}>{hold.text}</Overlay>}
        </div>
        <footer className="grid grid-cols-2 gap-2 px-3 py-2 font-head text-sm sm:grid-cols-4">
          <span>EXPLORER: {info ? `${info.position.x.toFixed(1)}, ${info.position.y.toFixed(1)}` : '…'}</span>
          <span>ROOM: {roomName ?? '—'}</span>
          <span>HEALTH: {info?.health ?? '…'}</span>
          <span className="text-dim">TICK {info?.tick ?? '…'}</span>
        </footer>
      </div>
    </main>
  );
}

const ENDINGS = {
  ABANDONED: 'The mission was abandoned. A player left, or did not come back within 60 seconds.',
};

function Ended({ ended }) {
  return (
    <Page>
      <h1 className="text-4xl">MISSION ENDED</h1>
      <p>{ENDINGS[ended.outcome] ?? ended.outcome}</p>
      <Link className="btn" to="/" onClick={clearEnded}>Back to menu</Link>
    </Page>
  );
}

export default function Match() {
  const { match, ended } = useSession();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  if (ended) return <Ended ended={ended} />;
  if (!match) {
    return (
      <Page>
        <h1 className="text-4xl">MATCH</h1>
        {waited ? <p>There is no match running for you.</p> : <p>Looking for your match…</p>}
        {waited && <Link className="btn" to="/">Back to menu</Link>}
      </Page>
    );
  }
  return match.role === PlayerRole.EXPLORER ? <ExplorerScreen /> : <OperatorScreen />;
}
