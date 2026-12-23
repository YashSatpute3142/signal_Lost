import { afterEach, describe, expect, it } from 'vitest';
import { io as connect } from 'socket.io-client';
import { createIceSource } from '../src/modules/voice-ice.js';
import { origin, startServer } from './helpers.js';

let server;
afterEach(() => server?.close());
const open = (url, ticket) => new Promise((resolve) => {
  const socket = connect(url, { auth: { ticket }, extraHeaders: { origin }, transports: ['websocket'], forceNew: true, reconnection: false });
  socket.once('connect', () => { socket.close(); resolve('in'); }).once('connect_error', (e) => resolve(e.message));
});

describe('release', () => {
  it('a ticket signs the socket in once, and only for a signed-in player', async () => {
    server = await startServer();
    const me = await server.player('ticket_user');
    const ask = (cookie) => fetch(`${server.url}/api/auth/socket-ticket`, { method: 'POST', headers: { cookie } });
    expect((await ask('')).status).toBe(401);
    const { data } = await (await ask(me.cookie)).json();
    expect(await open(server.url, data.ticket)).toBe('in');
    expect(await open(server.url, data.ticket)).toBe('UNAUTHENTICATED');
  });

  it('health fails when the database is down', async () => {
    server = await startServer();
    expect((await fetch(`${server.url}/api/health`)).status).toBe(200);
    server.store.ping = async () => { throw new Error('down'); };
    expect((await fetch(`${server.url}/api/health`)).status).toBe(503);
  });

  it('uses Cloudflare passwords without port 53, and falls back to STUN', async () => {
    const keys = { stun: 'stun:x:3478', keyId: 'id', apiToken: 'token' };
    const ok = async () => ({ ok: true, json: async () => ({ iceServers: [{ urls: ['turn:t:3478?transport=udp', 'turn:t:53?transport=udp'], username: 'u', credential: 'c' }] }) });
    expect((await createIceSource({ ...keys, request: ok })())[0].urls).toEqual(['turn:t:3478?transport=udp']);
    expect(await createIceSource({ ...keys, request: async () => ({ ok: false, status: 401 }) })()).toEqual([{ urls: 'stun:x:3478' }]);
  });
});
