import { io } from 'socket.io-client';
import { create } from 'zustand';
import { EVENTS } from '@signal-lost/shared';

export const useSession = create(() => ({ user: null, checked: false, serverUp: false, room: null, connected: false, error: '' }));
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
  socket.on(EVENTS.ROOM_UPDATED, (room) => set({ room }));
}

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
  set({ user: null, room: null, connected: false });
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
