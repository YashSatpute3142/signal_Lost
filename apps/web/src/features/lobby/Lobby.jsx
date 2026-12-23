import { useState } from 'react';
import { Link } from 'react-router';
import { DIFFICULTY, DEFAULT_DIFFICULTY, EVENTS, OBJECTIVES, PlayerRole } from '@signal-lost/shared';
import { Portrait } from '../../game/PixelScene.jsx';
import { Screen, minutes } from '../../pages.jsx';
import { send, signOut, useSession } from '../../socket/session.js';
import Auth from '../auth/Auth.jsx';

const LEVEL_COLOR = { EASY: 'border-green text-green', HARD: 'border-amber text-amber', DEATH: 'border-coral text-coral' };

// The room code on a plate. The letters on the plate are only decoration: the code itself is the hidden text.
function CodePlate({ code }) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="panel flex flex-wrap items-center justify-between gap-4">
      <span className="tab">Room code</span>
      <span className="plate" aria-hidden="true">{[...code].map((letter, i) => <b key={i}>{letter}</b>)}</span>
      <span className="sr-only">{code}</span>
      <button className="btn !w-auto !py-2 !text-sm" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy code'}</button>
    </section>
  );
}

function RoleCard({ role, player }) {
  const state = !player ? null : !player.connected ? { text: '✖ DISCONNECTED', led: 'bad', color: 'text-coral' } : player.ready ? { text: '✔ READY', led: 'on', color: 'text-green' } : { text: '… NOT READY', led: 'warn', color: 'text-dim' };
  return (
    <section className="panel flex items-center gap-4">
      <span className="tab">{role === PlayerRole.EXPLORER ? 'Inside the facility' : 'At the console'}</span>
      <Portrait kind={role} lit={Boolean(player?.ready)} />
      <div className="min-w-0">
        <h2 className="text-lg">{role}</h2>
        {player ? (
          <>
            <p className="truncate text-lg">{player.username}</p>
            <p className="flex items-center gap-2"><span className={`led ${state.led}`} aria-hidden="true" /><span className={state.color}>{state.text}</span></p>
          </>
        ) : <p className="text-dim">Waiting for a player…</p>}
      </div>
    </section>
  );
}

function Difficulty({ room, host }) {
  const chosen = room.difficulty ?? DEFAULT_DIFFICULTY;
  return (
    <section className="panel" aria-label="Difficulty">
      <span className="tab">Difficulty</span>
      <div role="radiogroup" aria-label="Difficulty" className="grid gap-3 sm:grid-cols-3">
        {Object.entries(DIFFICULTY).map(([key, level]) => (
          <button
            key={key}
            role="radio"
            aria-checked={chosen === key}
            disabled={!host}
            className={`level ${chosen === key ? LEVEL_COLOR[key] : 'text-dim'} disabled:cursor-default`}
            onClick={() => send(EVENTS.ROOM_SELECT_DIFFICULTY, { difficulty: key })}
          >
            <span className="flex items-center justify-between font-head text-lg">{level.label}<span className={`led ${chosen === key ? 'on' : ''}`} aria-hidden="true" /></span>
            <span className="block text-sm">{minutes(level.matchMs)} to escape</span>
            <span className="block text-sm">lockdown {minutes(level.lockdownMs)} · score ×{level.scoreMultiplier}</span>
          </button>
        ))}
      </div>
      {!host && <p className="mt-3 text-sm text-dim">The host chooses the difficulty.</p>}
    </section>
  );
}

export function Room({ room, userId }) {
  const me = room.players.find((p) => p.userId === userId);
  if (!me) return null;
  const host = room.hostId === userId;
  const swapTo = me.role === PlayerRole.EXPLORER ? PlayerRole.OPERATOR : PlayerRole.EXPLORER;
  return (
    <div className="grid gap-6">
      <CodePlate code={room.code} />
      <div className="grid gap-6 md:grid-cols-2">
        {Object.values(PlayerRole).map((role) => <RoleCard key={role} role={role} player={room.players.find((x) => x.role === role)} />)}
      </div>
      <Difficulty room={room} host={host} />
      <section className="panel">
        <span className="tab">Mission · The Forgotten Laboratory</span>
        <ul className="grid gap-1 sm:grid-cols-2">
          {OBJECTIVES.map((o) => <li key={o.key}><span className="text-amber">▸</span> {o.title}{o.optional && <span className="text-dim"> (optional)</span>}</li>)}
        </ul>
      </section>
      <div className="grid gap-4 sm:grid-cols-2">
        <button className="btn" onClick={() => send(EVENTS.PLAYER_SELECT_ROLE, { role: swapTo })}>{room.players.length > 1 ? 'Swap roles' : `Play as ${swapTo}`}</button>
        <button className="btn" data-sound="ready" aria-pressed={me.ready} onClick={() => send(EVENTS.PLAYER_READY, { ready: !me.ready })}>{me.ready ? 'Not ready' : 'Ready'}</button>
        {room.status === 'READY' && host
          ? <button className="btn btn-main" onClick={() => send(EVENTS.GAME_START)}>Start game</button>
          : <button className="btn" disabled>{room.status === 'READY' ? 'Waiting for the host to start' : 'Start game needs two ready players'}</button>}
        <button className="btn" data-sound="back" onClick={() => send(EVENTS.ROOM_LEAVE)}>Leave</button>
      </div>
    </div>
  );
}

export default function Lobby() {
  const { user, checked, room, connected, error } = useSession();
  const [code, setCode] = useState('');
  return (
    <Screen width="max-w-4xl" label="BRIEFING ROOM">
      <h1 className="title !text-5xl sm:!text-6xl">LOBBY</h1>
      {!checked ? <p>Connecting…</p> : !user ? <Auth /> : (
        <>
          <p className="flex flex-wrap items-center gap-2 font-head text-sm text-dim">
            <span className={`led ${connected ? 'on' : 'warn'}`} aria-hidden="true" />
            {user.username} · {connected ? 'ONLINE' : 'RECONNECTING…'} <button className="hover:text-amber" onClick={signOut}>[SIGN OUT]</button>
          </p>
          {error && <p role="alert" className="border-2 border-red bg-blood/30 px-3 py-2 text-coral">{error}</p>}
          {!connected ? null : room ? <Room room={room} userId={user.id} /> : (
            <div className="grid gap-6 md:grid-cols-2">
              <section className="panel grid content-start gap-3">
                <span className="tab">New mission</span>
                <p className="text-dim">Open a room and give the code to your partner.</p>
                <button className="btn btn-main" onClick={() => send(EVENTS.ROOM_CREATE)}>Create game</button>
              </section>
              <form className="panel grid content-start gap-3" onSubmit={(e) => { e.preventDefault(); send(EVENTS.ROOM_JOIN, { code }); }}>
                <span className="tab">Join a mission</span>
                <input className="field text-center font-head text-2xl tracking-[0.4em] uppercase" aria-label="Room code" placeholder="CODE" maxLength={6} minLength={6} required value={code} onChange={(e) => setCode(e.target.value.trim())} />
                <button className="btn">Join game</button>
              </form>
            </div>
          )}
        </>
      )}
      <Link className="btn" data-sound="back" to="/">Back to menu</Link>
    </Screen>
  );
}
