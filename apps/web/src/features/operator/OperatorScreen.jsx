import { EVENTS } from '@signal-lost/shared';
import { useEffect, useRef, useState } from 'react';
import { Header, Overlay, subscribe, useHold } from '../../game/match-ui.jsx';
import { renderFeed } from '../../game/render.js';
import { ObjectivePanel } from '../mission/MissionPanel.jsx';
import RadioPanel from '../radio/RadioPanel.jsx';
import { approveTerminal, send, useSession } from '../../socket/session.js';
import { CELL, drawBlueprint } from './blueprint.js';

export default function OperatorScreen() {
  const mapRef = useRef(null);
  const feedRef = useRef(null);
  const hold = useHold();
  const { doors, requests, terminalRequests, feed, error, mission } = useSession();
  const offline = (id) => !mission.power || mission.cameras[id] === false;
  const [map, setMap] = useState(null);
  const [info, setInfo] = useState(null);
  const [selected, setSelected] = useState(null);
  const data = useRef({ doors, requests, selected, dark: !mission.power });
  data.current = { doors, requests, selected, dark: !mission.power };
  const target = useRef(null);

  useEffect(() => subscribe((kind, message) => {
    if (kind === 'restored' && message.map) {
      setMap(message.map);
      // After a refresh or reconnect, ask for the camera we were watching again.
      if (data.current.selected) send(EVENTS.CAMERA_REQUEST, { cameraId: data.current.selected });
    }
    if (!message.explorer) return;
    target.current = message.explorer.position;
    setInfo((old) => (old && old.roomId === message.explorer.roomId && old.health === message.explorer.health ? old : message.explorer));
  }), []);

  useEffect(() => {
    if (!map) return undefined;
    const canvas = mapRef.current;
    canvas.width = map.tiles[0].length * CELL;
    canvas.height = map.tiles.length * CELL;
    const ctx = canvas.getContext('2d');
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let shown = null;
    let frame;
    const loop = (now) => {
      const goal = target.current;
      if (goal) shown = shown ? { x: shown.x + (goal.x - shown.x) * 0.4, y: shown.y + (goal.y - shown.y) * 0.4 } : goal;
      const d = data.current;
      drawBlueprint(ctx, map, { doors: d.doors, explorer: shown, camera: d.selected, requests: d.requests, dark: d.dark, blink: still || Math.floor(now / 500) % 2 === 0 });
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [map]);

  const cameras = map?.cameras ?? [];
  const camera = cameras.find((c) => c.id === selected);
  const picture = feed && feed.cameraId === selected ? feed : null;
  const dark = Boolean(selected) && offline(selected); // the selected camera has no power
  useEffect(() => {
    if (picture && camera && !offline(camera.id)) renderFeed(feedRef.current.getContext('2d'), picture, camera);
  }, [picture, camera, mission.power, mission.cameras]);

  const watch = (id) => {
    setSelected(id);
    send(EVENTS.CAMERA_REQUEST, { cameraId: id });
  };
  const click = (event) => {
    const box = mapRef.current.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * map.tiles[0].length;
    const y = ((event.clientY - box.top) / box.height) * map.tiles.length;
    const hit = cameras.find((c) => Math.hypot(x - c.x - 0.5, y - c.y - 0.5) < 1.2);
    if (hit) watch(hit.id);
  };

  const roomName = (id) => map?.rooms.find((r) => r.id === id)?.name;
  // A door is named after the rooms on its two sides.
  const doorName = (door) => {
    const near = [[0, -1], [0, 1], [-1, 0], [1, 0]]
      .map(([dx, dy]) => map.rooms.find((r) => door.x + dx >= r.x && door.x + dx < r.x + r.w && door.y + dy >= r.y && door.y + dy < r.y + r.h)?.name)
      .filter(Boolean);
    return near.join(' / ') || door.id;
  };
  const controlled = map ? doors.filter((d) => d.electronic) : [];

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-3">
      <div className="w-full max-w-[1280px] border-2 border-metal bg-panel">
        <Header role="OPERATOR">
          FACILITY CONTROL · {mission.power ? <span className="text-green">POWER ON</span> : <span className="text-[#ff8a70]">POWER FAILURE · ALARM</span>}
        </Header>
        <div className="grid border-y-2 border-metal lg:grid-cols-[1fr_19rem]">
          <div className="relative self-stretch bg-[#0d2238] p-2">
            <canvas ref={mapRef} onClick={click} className="w-full" aria-label="Facility map with doors, cameras and the Explorer" />
            <p className="text-xs text-[#8fb6d6]">Diamond: Explorer. Numbers: cameras (X: offline). Door marked L: locked, electronic. Two posts: open door.</p>
            {mission.alarm && <div className="alarm-frame" aria-hidden="true" />}
            {hold.held && <Overlay title={hold.title}>{hold.text}</Overlay>}
          </div>
          <aside className="flex flex-col gap-3 border-metal p-3 text-sm max-lg:border-t-2 lg:border-l-2">
            <ObjectivePanel />
            {terminalRequests.length > 0 && (
              <div>
                <h2 className="text-sm">Terminal requests</h2>
                {terminalRequests.map((r) => (
                  <div key={r.terminalId} className="border-2 border-amber p-2">
                    <p className="text-amber" role="alert">Explorer asks for access: {r.name}.</p>
                    <button className="btn mt-1 w-full" disabled={hold.held} onClick={() => approveTerminal(r.terminalId)}>Approve access</button>
                  </div>
                ))}
              </div>
            )}
            <div>
              <h2 className="text-sm">Cameras</h2>
              <div className="grid grid-cols-5 gap-1">
                {cameras.map((c) => (
                  <button key={c.id} onClick={() => watch(c.id)} aria-pressed={c.id === selected} aria-label={`Camera ${c.name}${offline(c.id) ? ' (offline)' : ''}`}
                    className={`border-2 py-1 font-head ${offline(c.id) ? 'border-[#c4483b] text-[#ff8a70]' : c.id === selected ? 'border-amber text-amber' : 'border-metal'}`}>{offline(c.id) ? 'X' : c.id.slice(-1)}</button>
                ))}
              </div>
            </div>
            <figure className="mx-auto w-44">
              <div className="relative aspect-square border-2 border-metal bg-dark">
                <canvas ref={feedRef} width={416} height={416} className={`h-full w-full ${picture && !dark ? '' : 'invisible'}`} style={{ imageRendering: 'pixelated', filter: 'grayscale(1) sepia(.5) hue-rotate(60deg) brightness(1.5) contrast(1.15)' }} aria-label="Camera picture" />
                <div className="pointer-events-none absolute inset-0" style={{ background: 'repeating-linear-gradient(transparent 0 3px, rgba(0,0,0,.35) 3px 4px)' }} />
                {!picture && !dark && <p className="absolute inset-0 flex items-center justify-center text-dim">{selected ? 'Tuning…' : 'Choose a camera'}</p>}
                {dark && <p className="absolute inset-0 flex items-center justify-center px-2 text-center font-head text-[#ff8a70]" role="status">CAMERA OFFLINE · NO POWER</p>}
              </div>
              <figcaption className="text-dim">{camera ? camera.name : 'No signal selected'}</figcaption>
            </figure>
            <div>
              <h2 className="text-sm">Electronic doors</h2>
              {controlled.map((door) => {
                const asked = requests.includes(door.id);
                return (
                  <div key={door.id} className={`border-2 p-2 ${asked ? 'border-amber' : 'border-metal'}`}>
                    {asked && <p className="text-amber" role="alert">Explorer asks you to unlock this door.</p>}
                    <p>{doorName(door)}</p>
                    <p className={door.state === 'LOCKED' ? 'text-[#ff8a70]' : 'text-green'}>{door.state}</p>
                    {door.state === 'LOCKED' && <button className="btn mt-1 w-full" disabled={hold.held} onClick={() => send(EVENTS.DOOR_UNLOCK, { doorId: door.id })}>Unlock door</button>}
                  </div>
                );
              })}
            </div>
            <p role="status" className="text-amber">{error}</p>
          </aside>
        </div>
        <RadioPanel role="OPERATOR" held={hold.held} />
        <footer className="flex flex-wrap justify-between gap-2 px-3 py-2 font-head text-sm">
          <span className="text-green">EXPLORER: {info?.health === 0 ? 'DOWN' : info ? 'ALIVE' : '…'}</span>
          <span>HEALTH: {info?.health ?? '…'}</span>
          <span>LOCATION: {info ? (roomName(info.roomId) ?? 'In a doorway') : '…'}</span>
        </footer>
      </div>
    </main>
  );
}
