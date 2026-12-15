import { randomUUID } from 'node:crypto';
import { io as connect } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { memoryStore } from './memory-store.js';

const origin = 'http://localhost:5173';
let server, io, url;
const sockets = [];
const post = (path, body, headers = {}) => fetch(`${url}/api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
async function player(name) {
  const res = await post('register', { username: name, email: `${name}@test.dev`, password: 'password123' });
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const socket = connect(url, { extraHeaders: { cookie, origin }, transports: ['websocket'], forceNew: true });
  sockets.push(socket);
  await new Promise((resolve, reject) => socket.once('connect', resolve).once('connect_error', reject));
  return { cookie, send: (event, data = {}, requestId = randomUUID()) => socket.emitWithAck(event, { requestId, ...data }) };
}

beforeAll(async () => {
  ({ server, io } = createApp({ store: memoryStore(), secret: 's'.repeat(32), origin }));
  await new Promise((resolve) => server.listen(0, resolve));
  url = `http://localhost:${server.address().port}`;
});
afterAll(async () => {
  sockets.forEach((s) => s.close());
  await io.close();
});

describe('accounts and lobby', () => {
  it('two join, a third is refused, roles stay unique, both become ready', async () => {
    const [a, b, c] = [await player('alice'), await player('bob'), await player('carol')];
    const { data: room } = await a.send('room:create');
    const joins = await Promise.all([b, c].map((p) => p.send('room:join', { code: room.code.toLowerCase() })));
    expect(joins.filter((j) => j.ok)).toHaveLength(1);
    expect(joins.find((j) => !j.ok).error.code).toBe('ROOM_FULL');
    const second = joins[0].ok ? b : c;
    expect((await a.send('player:ready', { ready: true })).ok).toBe(true);
    expect((await second.send('player:select-role', { role: 'EXPLORER' })).error.code).toBe('ROLE_TAKEN');
    await second.send('player:ready', { ready: true }, 'same');
    await second.send('player:ready', { ready: false }, 'same'); // repeated id: ignored
    const { data } = await a.send('room:join', { code: room.code });
    expect(data.status).toBe('READY');
    expect(new Set(data.players.map((p) => p.role)).size).toBe(2);
  });
  it('rejects bad payloads and limits room-code guessing', async () => {
    const d = await player('dave');
    expect((await d.send('room:join', { code: '!' })).error.code).toBe('INVALID_PAYLOAD');
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await d.send('room:join', { code: 'ZZZZZZ' })).error.code);
    expect(codes.at(-1)).toBe('RATE_LIMITED');
  });
  it('rejects duplicates, wrong passwords, other origins and logged-out cookies', async () => {
    const e = await player('erin');
    expect((await post('register', { username: 'erin', email: 'erin@test.dev', password: 'password123' })).status).toBe(409);
    expect((await post('login', { email: 'erin@test.dev', password: 'wrongpass1' })).status).toBe(401);
    expect((await post('logout', {}, { origin: 'http://evil.example' })).status).toBe(403);
    await post('logout', {}, { cookie: e.cookie });
    expect((await fetch(`${url}/api/auth/me`, { headers: { cookie: e.cookie } })).status).toBe(401);
  });
  it('limits repeated sign-in attempts', async () => {
    let status;
    for (let i = 0; i < 11; i++) status = (await post('login', { email: 'x@test.dev', password: 'password123' })).status;
    expect(status).toBe(429);
  });
});
