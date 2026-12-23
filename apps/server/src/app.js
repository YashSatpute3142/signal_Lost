import { createServer } from 'node:http';
import express from 'express';
import { GAME } from '@signal-lost/shared';
import { createLimiter } from './middleware/limiter.js';
import { createAuth } from './modules/auth/auth.js';
import { FACILITIES } from './game/maps/index.js';
import { createRooms } from './modules/rooms/rooms.js';
import { createResults } from './modules/results/results.js';
import { createGateway } from './realtime/gateway.js';

export function createApp({ store, secret, origin, production = false, graceMs = GAME.RECONNECT_GRACE_MS, matchDurationMs, lockdownMs, maps = FACILITIES, testSignal, iceServers, trustProxy = 0 }) {
  const app = express();
  const limit = createLimiter();
  const auth = createAuth({ store, secret, production, limit });
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    // One log line per refused or failed request. No bodies, cookies or passwords.
    res.on('finish', () => { if (res.statusCode >= 400 && production) console.log(JSON.stringify({ time: new Date().toISOString(), method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode })); });
    next();
  });
  app.use(express.json({ limit: '4kb' }));
  // Block requests started by other websites.
  app.use((req, res, next) => {
    if (req.headers.origin && req.headers.origin !== origin) return res.status(403).json({ ok: false, error: { code: 'FORBIDDEN', message: 'Wrong origin.' } });
    next();
  });
  app.get('/api/health', async (_req, res) => {
    try {
      await store.ping();
      res.json({ ok: true, data: { status: 'up', database: 'up' } });
    } catch {
      res.status(503).json({ ok: false, error: { code: 'SERVER_ERROR', message: 'The database is down.' } });
    }
  });
  app.use('/api/auth', auth.router);
  app.use('/api/results', createResults({ store, auth, limit }));
  // eslint-disable-next-line no-unused-vars -- Express needs all four arguments.
  app.use((error, _req, res, _next) => {
    const status = error.status ?? 500;
    if (status === 500) console.error(error);
    res.status(status).json({ ok: false, error: { code: status === 500 ? 'SERVER_ERROR' : 'INVALID_PAYLOAD', message: 'The request failed.' } });
  });
  const server = createServer(app);
  const { io, sessions } = createGateway(server, { auth, rooms: createRooms(store), store, maps, origin, limit, graceMs, matchDurationMs, lockdownMs, iceServers, testSignal: !production && ['WEAK', 'CRITICAL'].includes(testSignal) ? testSignal : undefined });
  app.set('io', io);
  return { server, io, sessions };
}
