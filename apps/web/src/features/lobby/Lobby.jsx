import { useState } from 'react';
import { Link } from 'react-router';
import { EVENTS, PlayerRole } from '@signal-lost/shared';
import { send, signOut, useSession } from '../../socket/session.js';
import Auth from '../auth/Auth.jsx';

export function Room({ room, userId }) {
  const [copied, setCopied] = useState(false);
  const me = room.players.find((p) => p.userId === userId);
  if (!me) return null;
  const swapTo = me.role === PlayerRole.EXPLORER ? PlayerRole.OPERATOR : PlayerRole.EXPLORER;
  return (
    <>
      <div className="box">
        ROOM CODE<br /><b className="text-4xl tracking-[0.3em]">{room.code}</b>{' '}
        <button className="hover:text-amber" onClick={() => navigator.clipboard.writeText(room.code).then(() => setCopied(true))}>[{copied ? 'COPIED' : 'COPY'}]</button>
      </div>
      {Object.values(PlayerRole).map((role) => {
        const p = room.players.find((x) => x.role === role);
        return (
          <div key={role} className="box">
            <h2>{role}</h2>
            {p ? <>{p.username} · <span className={p.ready ? 'text-green' : 'text-dim'}>{!p.connected ? '✖ DISCONNECTED' : p.ready ? '✔ READY' : '… NOT READY'}</span></> : <span className="text-dim">Waiting for a player…</span>}
          </div>
        );
      })}
      <button className="btn" onClick={() => send(EVENTS.PLAYER_SELECT_ROLE, { role: swapTo })}>{room.players.length > 1 ? 'Swap roles' : `Play as ${swapTo}`}</button>
      <button className="btn" aria-pressed={me.ready} onClick={() => send(EVENTS.PLAYER_READY, { ready: !me.ready })}>{me.ready ? 'Not ready' : 'Ready'}</button>
      {room.status === 'READY' && room.hostId === userId
        ? <button className="btn border-green text-green" onClick={() => send(EVENTS.GAME_START)}>Start game</button>
        : <button className="btn" disabled>{room.status === 'READY' ? 'Waiting for the host to start' : 'Start game needs two ready players'}</button>}
      <button className="btn" onClick={() => send(EVENTS.ROOM_LEAVE)}>Leave</button>
    </>
  );
}

export default function Lobby() {
  const { user, checked, room, connected, error } = useSession();
  const [code, setCode] = useState('');
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 p-6">
      <h1 className="text-4xl">LOBBY</h1>
      {!checked ? <p>Connecting…</p> : !user ? <Auth /> : (
        <>
          <p className="text-dim">{user.username} · {connected ? 'ONLINE' : 'RECONNECTING…'} <button className="hover:text-amber" onClick={signOut}>[SIGN OUT]</button></p>
          {error && <p role="alert" className="text-amber">{error}</p>}
          {!connected ? null : room ? <Room room={room} userId={user.id} /> : (
            <>
              <button className="btn" onClick={() => send(EVENTS.ROOM_CREATE)}>Create game</button>
              <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); send(EVENTS.ROOM_JOIN, { code }); }}>
                <input className="field uppercase" aria-label="Room code" placeholder="ROOM CODE" maxLength={6} minLength={6} required value={code} onChange={(e) => setCode(e.target.value.trim())} />
                <button className="btn">Join game</button>
              </form>
            </>
          )}
        </>
      )}
      <Link className="btn" to="/">Back to menu</Link>
    </main>
  );
}
