import { io } from 'socket.io-client';
import { create } from 'zustand';
import { EVENTS } from '@signal-lost/shared';

export const useSession = create(() => ({
  user: null, checked: false, serverUp: false, room: null, connected: false, error: '',
  match: null, // { matchId, role } while a match is running
  matchRoom: null, // the match's players and who is connected
  ended: null, // the game:ended result, until the player leaves the result screen
  doors: [], requests: [], feed: null, // Operator: door states, unlock requests, the camera being watched
}));
// Fast data lives outside React state: movement arrives 20 times a second.
export const live = { restored: null, latest: null, listener: null };
const set = useSession.setState;
let socket;

export async function api(path, body) {
  try {
    const res = await fetch(`/api/${path}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return await res.json();
  } catch {
    return { ok: false, error: { code: 'OFFLINE', message: 'Cannot reach the server.' } };
  }
}

export function signedIn(user) {
  set({ user, checked: true, error: '' });
  socket?.disconnect();
  socket = io({ transports: ['websocket'] });
  socket.on('connect', () => set({ connected: true, room: null, error: '' }));
  socket.on('disconnect', () => set({ connected: false }));
  socket.on('connect_error', (e) => set(e.message === 'UNAUTHENTICATED' ? { user: null } : { error: 'Cannot reach the server.' }));
  socket.on(EVENTS.ROOM_UPDATED, (room) => {
    if (room.status === 'STARTED') set({ matchRoom: room });
    else if (room.status === 'COMPLETED' || room.status === 'CLOSED') set({ room: null, matchRoom: null });
    else set({ room });
  });
  // The server says this on a new match and again whenever we come back: ask for a full snapshot.
  socket.on(EVENTS.GAME_STARTED, (match) => {
    live.restored = null;
    live.latest = null;
    set({ match, ended: null, room: null });
    send(EVENTS.SESSION_RESUME, { matchId: match.matchId });
  });
  socket.on(EVENTS.DOOR_UNLOCK_REQUEST, ({ doorId }) => set((s) => ({ requests: [...new Set([...s.requests, doorId])] })));
  socket.on(EVENTS.FACILITY_UPDATED, ({ doors }) => set((s) => ({ doors, requests: s.requests.filter((id) => doors.find((d) => d.id === id)?.state === 'LOCKED') })));
  socket.on(EVENTS.CAMERA_FEED, (feed) => set({ feed }));
  socket.on(EVENTS.SESSION_RESTORED, (snapshot) => {
    set({ doors: snapshot.map?.doors ?? [], requests: snapshot.unlockRequests ?? [], feed: null });
    live.restored = snapshot;
    live.latest = null;
    live.listener?.('restored', snapshot);
  });
  socket.on(EVENTS.PLAYER_STATE, (state) => {
    live.latest = state;
    live.listener?.('state', state);
  });
  socket.on(EVENTS.GAME_ENDED, (ended) => {
    live.restored = null;
    live.latest = null;
    set({ ended, match: null, matchRoom: null, room: null });
  });
}

export const clearEnded = () => set({ ended: null });

// Movement is "volatile": if the connection is down it is dropped, never queued up for later.
export const sendInput = (input) => socket?.volatile.emit(EVENTS.PLAYER_INPUT, input);

export async function start() {
  const health = await api('health');
  set({ serverUp: health.ok });
  const me = health.ok ? await api('auth/me') : health;
  if (me.ok) signedIn(me.data);
  else set({ checked: true });
}

export async function signOut() {
  const result = await api('auth/logout', {});
  if (!result.ok) return set({ error: result.error.message });
  socket?.disconnect();
  set({ user: null, room: null, match: null, matchRoom: null, ended: null, connected: false });
}

export async function send(event, data = {}) {
  set({ error: '' });
  try {
    // crypto.randomUUID needs HTTPS or localhost.
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const answer = await socket.timeout(5000).emitWithAck(event, { requestId, ...data });
    if (!answer.ok) set({ error: answer.error.message });
    else if (event === EVENTS.ROOM_LEAVE) set({ room: null });
    else if (answer.data) set({ room: answer.data });
  } catch {
    set({ error: 'The server did not answer.' });
  }
}
