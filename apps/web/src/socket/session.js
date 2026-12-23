import { io } from 'socket.io-client';
import { create } from 'zustand';
import { EVENTS, GAME, RADIO } from '@signal-lost/shared';
import { noticeFor } from '../features/mission/notices.js';
import { attachVoice, setSignal, stopVoice } from '../features/voice/voice.js';
import { stopAllLoops } from '../audio/engine.js';
import { soundForAlarm, soundForEnd, soundForInteraction, soundForRadio, soundForRadioSent, soundForSignal, startMatchSound } from '../audio/events.js';
import { play } from '../audio/engine.js';

// What the mission looks like before the server has said anything: the clock is full and only the research data is open.
export const initialMission = () => ({
  objectives: { GENERATOR: 'LOCKED', TERMINALS: 'LOCKED', RESEARCH_DATA: 'AVAILABLE', EXTRACTION: 'LOCKED' },
  counts: {}, // for counted objectives: key -> { done, total }
  remainingMs: GAME.MATCH_DURATION_MS, lockdownMs: null, paused: false, power: true, alarm: false, cameras: {},
});

export const useSession = create(() => ({
  mission: initialMission(), // objectives, the countdown, power and the alarm
  hold: null, // Explorer: { objectId, progress } while E is held at the generator or a terminal
  terminals: {}, // Explorer: what they know of each terminal: REQUESTED, APPROVED or DONE
  terminalRequests: [], // Operator: [{ terminalId, name }] waiting for an answer
  notice: '', // a short message about the last thing the Explorer did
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
let noticeTimer;
let lastSignal = 'NORMAL';
const TERMINAL_STATE = { REQUESTED: 'REQUESTED', APPROVED: 'APPROVED', STARTED: 'APPROVED', COLLECTED: 'DONE' };

// Shows a short message for a few seconds.
export function tell(notice) {
  clearTimeout(noticeTimer);
  set({ notice });
  if (notice) noticeTimer = setTimeout(() => set({ notice: '' }), 4000);
}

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
  // Online, the live connection goes straight to the game server and signs in with a one-use ticket.
  const server = import.meta.env.VITE_SERVER_URL;
  const ticket = (done) => fetch('/api/auth/socket-ticket', { method: 'POST' }).then((res) => res.json()).then((body) => done({ ticket: body.data?.ticket }), () => done({}));
  socket = server ? io(server, { transports: ['websocket'], auth: ticket }) : io({ transports: ['websocket'] });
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
    stopAllLoops();
    startMatchSound();
    live.restored = null;
    live.latest = null;
    set({ radio: [], match, ended: null, room: null, mission: initialMission(), hold: null, notice: '', terminals: {}, terminalRequests: [] });
    send(EVENTS.SESSION_RESUME, { matchId: match.matchId });
  });
  attachVoice(socket, request);
  const incoming = (m) => m.senderRole !== useSession.getState().match?.role;
  const add = (entry) => set((s) => ({ radio: [...s.radio, entry].slice(-RADIO.HISTORY) }));
  const update = (id, change) => set((s) => ({ radio: s.radio.map((m) => (m.id === id ? { ...m, ...change } : m)) }));
  socket.on(EVENTS.RADIO_MESSAGE, (m) => {
    if (!incoming(m)) return; // our own copy is already on screen
    add({ kind: 'radio', ...m });
    soundForRadio();
    request(EVENTS.RADIO_ACK, { messageId: m.id });
  });
  socket.on(EVENTS.RADIO_STATUS, ({ messageId, status }) => update(messageId, { status }));
  socket.on(EVENTS.SIGNAL_RECEIVED, (signal) => {
    add({ kind: 'signal', ...signal });
    if (signal.senderRole !== useSession.getState().match?.role) soundForSignal();
  });
  socket.on(EVENTS.DOOR_UNLOCK_REQUEST, ({ doorId }) => {
    play('terminalChirp', { gain: 0.4 });
    set((s) => ({ requests: [...new Set([...s.requests, doorId])] }));
  });
  socket.on(EVENTS.FACILITY_UPDATED, ({ doors, power, alarm, cameras }) => set((s) => ({
    doors,
    requests: s.requests.filter((id) => doors.find((d) => d.id === id)?.state === 'LOCKED'),
    mission: { ...s.mission, power, alarm, cameras: Object.fromEntries(cameras.map((c) => [c.id, c.online])) },
  })));
  socket.on(EVENTS.OBJECTIVE_UPDATED, ({ key, status, done, total }) => set((s) => ({
    mission: {
      ...s.mission,
      objectives: { ...s.mission.objectives, [key]: status },
      counts: total === undefined ? s.mission.counts : { ...s.mission.counts, [key]: { done, total } },
    },
  })));
  socket.on(EVENTS.MISSION_TIMER, ({ remainingMs, paused, lockdownMs = null }) => set((s) => ({ mission: { ...s.mission, remainingMs, paused, lockdownMs } })));
  socket.on(EVENTS.TERMINAL_REQUEST, ({ terminalId, name }) => set((s) => ({
    terminalRequests: s.terminalRequests.some((r) => r.terminalId === terminalId) ? s.terminalRequests : [...s.terminalRequests, { terminalId, name }],
  })));
  // The alarm is on exactly while the power is out.
  socket.on(EVENTS.FACILITY_ALARM, ({ active }) => {
    if (active !== useSession.getState().mission.alarm) soundForAlarm(active);
    set((s) => ({ mission: { ...s.mission, alarm: active, power: !active } }));
  });
  socket.on(EVENTS.INTERACTION_RESULT, (result) => {
    set({ hold: result.result === 'STARTED' ? { objectId: result.objectId, progress: result.progress ?? 0 } : null });
    // What the Explorer knows about a terminal: asked, approved (a hold only starts after approval), or downloaded.
    const known = TERMINAL_STATE[result.result];
    if (known) set((s) => ({ terminals: { ...s.terminals, [result.objectId]: known } }));
    soundForInteraction(result);
    const text = noticeFor(result);
    if (text) tell(text);
  });
  socket.on(EVENTS.CAMERA_FEED, (feed) => set({ feed }));
  socket.on(EVENTS.SESSION_RESTORED, (snapshot) => {
    set({ doors: snapshot.map?.doors ?? [], requests: snapshot.unlockRequests ?? [], terminalRequests: [], feed: null }); // the server sends the open requests again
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
    if (state.signal && state.signal !== lastSignal && state.signal !== 'NORMAL') play('radioStatic', { gain: 0.5 });
    lastSignal = state.signal;
    setSignal(state.signal);
    live.listener?.('state', state);
  });
  socket.on(EVENTS.GAME_ENDED, (ended) => {
    live.restored = null;
    live.latest = null;
    soundForEnd(ended);
    set({ ended, match: null, matchRoom: null, room: null, hold: null, terminalRequests: [] });
  });
}

export const clearEnded = () => set({ ended: null });

// The Operator says yes to a terminal request.
export async function approveTerminal(terminalId) {
  await send(EVENTS.TERMINAL_APPROVE, { terminalId });
  if (!useSession.getState().error) set((s) => ({ terminalRequests: s.terminalRequests.filter((r) => r.terminalId !== terminalId) }));
}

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
  if (answer.ok) soundForRadioSent();
  const change = answer.ok ? { id: answer.data.messageId, sentAt: answer.data.sentAt, status: 'SENT' } : { status: 'FAILED' };
  set((s) => ({ radio: s.radio.map((m) => (m.id === local ? { ...m, ...change } : m)), error: answer.ok ? s.error : answer.error.message }));
}
