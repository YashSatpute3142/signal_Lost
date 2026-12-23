import { randomUUID } from 'node:crypto';
import { io as connect } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { memoryStore } from './memory-store.js';

export const origin = 'http://localhost:5173';

// Starts a real server on a free port with the in-memory store.
export async function startServer(options = {}) {
  const store = memoryStore();
  const app = createApp({ store, secret: 's'.repeat(32), origin, ...options });
  await new Promise((resolve) => app.server.listen(0, resolve));
  const url = `http://localhost:${app.server.address().port}`;
  const sockets = [];

  async function player(name) {
    const res = await fetch(`${url}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${sockets.length + 1}` },
      body: JSON.stringify({ username: name, email: `${name}@test.dev`, password: 'password123' }),
    });
    const cookie = res.headers.get('set-cookie').split(';')[0];
    const me = { name, cookie, events: [] };
    me.open = async () => {
      const socket = connect(url, { extraHeaders: { cookie, origin }, transports: ['websocket'], forceNew: true });
      sockets.push(socket);
      socket.onAny((event, payload) => me.events.push({ event, payload }));
      await new Promise((resolve, reject) => socket.once('connect', resolve).once('connect_error', reject));
      me.socket = socket;
    };
    await me.open();
    me.send = (event, data = {}) => me.socket.emitWithAck(event, { requestId: randomUUID(), ...data });
    // Waits for an event (already received or still to come) that passes the test.
    me.waitFor = (event, test = () => true, ms = 3000) => new Promise((resolve, reject) => {
      const failure = new Error(`Timed out waiting for ${event}`); // made here, so the stack names the test line that waited
      const found = () => me.events.find((e) => e.event === event && test(e.payload));
      const timer = setTimeout(() => { clearInterval(poll); reject(failure); }, ms);
      const poll = setInterval(() => { const hit = found(); if (hit) { clearTimeout(timer); clearInterval(poll); resolve(hit.payload); } }, 5);
    });
    me.last = (event) => me.events.findLast((e) => e.event === event)?.payload;
    me.clear = () => { me.events.length = 0; };
    return me;
  }

  // Two players in a READY room, the host (a) as Explorer.
  async function readyPair(names = ['host', 'guest']) {
    const [a, b] = [await player(names[0]), await player(names[1])];
    const { data: room } = await a.send('room:create', { preferredRole: 'EXPLORER' });
    await b.send('room:join', { code: room.code });
    await a.send('player:ready', { ready: true });
    await b.send('player:ready', { ready: true });
    return { a, b };
  }

  const close = async () => {
    app.sessions.shutdown();
    sockets.forEach((s) => s.close());
    await app.io.close();
  };
  return { ...app, store, url, player, readyPair, close };
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
