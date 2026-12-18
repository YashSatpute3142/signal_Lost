import { io } from 'socket.io-client';
import { create } from 'zustand';
import { EVENTS, RADIO } from '@signal-lost/shared';
import { attachVoice, setSignal, stopVoice } from '../features/voice/voice.js';

export const useSession = create(() => ({
  user: null, checked: false, serverUp: false, room: null, connected: false, error: '',
  match: null, // { matchId, role } while a match is running
  matchRoom: null, // the match's players and who is connected
  ended: null, // the game:ended result, until the player leaves the result screen
  doors: [], requests: [], radio: [], feed: null, // Operator: door states, unlock requests, the camera being watched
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
    stopVoice();
    live.restored = null;
    live.latest = null;
    set({ radio: [], match, ended: null, room: null });
    send(EVENTS.SESSION_RESUME, { matchId: match.matchId });
  });
  attachVoice(socket, request);
  const incoming = (m) => m.senderRole !== useSession.getState().match?.role;
  const add = (entry) => set((s) => ({ radio: [...s.radio, entry].slice(-RADIO.HISTORY) }));
  const update = (id, change) => set((s) => ({ radio: s.radio.map((m) => (m.id === id ? { ...m, ...change } : m)) }));
  socket.on(EVENTS.RADIO_MESSAGE, (m) => {
    if (!incoming(m)) return; // our own copy is already on screen
    add({ kind: 'radio', ...m });
    request(EVENTS.RADIO_ACK, { messageId: m.id });
  });
  socket.on(EVENTS.RADIO_STATUS, ({ messageId, status }) => update(messageId, { status }));
  socket.on(EVENTS.SIGNAL_RECEIVED, (signal) => add({ kind: 'signal', ...signal }));
  socket.on(EVENTS.DOOR_UNLOCK_REQUEST, ({ doorId }) => set((s) => ({ requests: [...new Set([...s.requests, doorId])] })));
  socket.on(EVENTS.FACILITY_UPDATED, ({ doors }) => set((s) => ({ doors, requests: s.requests.filter((id) => doors.find((d) => d.id === id)?.state === 'LOCKED') })));
  socket.on(EVENTS.CAMERA_FEED, (feed) => set({ feed }));
  socket.on(EVENTS.SESSION_RESTORED, (snapshot) => {
    set({ doors: snapshot.map?.doors ?? [], requests: snapshot.unlockRequests ?? [], feed: null });
    live.restored = snapshot;
    setSignal(snapshot.signal);
    const radio = snapshot.radioLog ?? [];
    set({ radio });
    for (const m of radio) if (m.kind === 'radio' && m.status === 'SENT' && incoming(m)) request(EVENTS.RADIO_ACK, { messageId: m.id });
    live.latest = null;
    live.listener?.('restored', snapshot);
  });
  socket.on(EVENTS.PLAYER_STATE, (state) => {
    live.latest = state;
    setSignal(state.signal);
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

export async function request(event, data = {}) {
  try {
    // crypto.randomUUID needs HTTPS or localhost.
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return await socket.timeout(5000).emitWithAck(event, { requestId, ...data });
  } catch {
    return { ok: false, error: { code: 'TIMEOUT', message: 'The server did not answer.' } };
  }
}

export async function send(event, data = {}) {
  set({ error: '' });
  const answer = await request(event, data);
  if (!answer.ok) set({ error: answer.error.message });
  else if (event === EVENTS.ROOM_LEAVE) set({ room: null });
  else if (answer.data) set({ room: answer.data });
}

// SENDING until the server accepts it, SENT until the other player's browser confirms, or FAILED.
export async function sendRadio(content) {
  const local = `local-${Date.now()}-${Math.random()}`;
  const senderRole = useSession.getState().match.role;
  set((s) => ({ radio: [...s.radio, { kind: 'radio', id: local, senderRole, content, sentAt: Date.now(), status: 'SENDING' }].slice(-RADIO.HISTORY) }));
  const answer = await request(EVENTS.RADIO_SEND, { content });
  const change = answer.ok ? { id: answer.data.messageId, sentAt: answer.data.sentAt, status: 'SENT' } : { status: 'FAILED' };
  set((s) => ({ radio: s.radio.map((m) => (m.id === local ? { ...m, ...change } : m)), error: answer.ok ? s.error : answer.error.message }));
}
