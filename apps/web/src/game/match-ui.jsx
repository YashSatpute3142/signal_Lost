import { EVENTS, GAME } from '@signal-lost/shared';
import { useState } from 'react';
import { MissionClock } from '../features/mission/MissionPanel.jsx';
import { live, send, useSession } from '../socket/session.js';

export function Header({ role, children }) {
  const [sure, setSure] = useState(false);
  return (
    <header className="flex items-center justify-between gap-3 px-3 py-2 font-head text-sm">
      <span className="text-amber"><span className="led on" aria-hidden="true" /> {role}</span>
      <span className="flex items-center gap-3"><MissionClock /><span className="text-dim">{children}</span></span>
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

export function Overlay({ title, children }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-dark/85 p-4 text-center" role="status">
      <h2 className="text-2xl">{title}</h2>
      <p>{children}</p>
    </div>
  );
}

// Why the match is not moving right now, if it is not.
export function useHold() {
  const { connected, matchRoom, user } = useSession();
  if (!connected) return { held: true, title: 'RECONNECTING', text: 'Lost the connection to the server. Trying again…' };
  const away = matchRoom?.players.find((p) => !p.connected && p.userId !== user?.id);
  if (away) return { held: true, title: 'PAUSED', text: `${away.username} (${away.role}) disconnected. They have ${GAME.RECONNECT_GRACE_MS / 1000} seconds to come back.` };
  return { held: false };
}

// Plays the snapshot that was already waiting, then every later one.
export function subscribe(apply) {
  if (live.restored) apply('restored', live.restored);
  if (live.latest) apply('state', live.latest);
  live.listener = apply;
  return () => { if (live.listener === apply) live.listener = null; };
}
