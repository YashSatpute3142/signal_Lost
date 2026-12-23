import { createHmac, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { loginSchema, registerSchema } from '@signal-lost/shared';

export const COOKIE = 'sl_session';
const WEEK = 7 * 24 * 60 * 60 * 1000;

export function createAuth({ store, secret, production, limit }) {
  const hash = (token) => createHmac('sha256', secret).update(token).digest('hex');
  const readToken = (header = '') => header.split(';').map((c) => c.trim().split('=')).find(([k]) => k === COOKIE)?.[1];
  const sessionFrom = async (header) => {
    const token = readToken(header);
    return token ? store.findSession(hash(token)) : null;
  };
  // Tickets: one use, 30 s. They let the live connection sign in when the web page is on another site.
  const tickets = new Map();
  const redeem = async (ticket) => {
    const entry = tickets.get(ticket);
    tickets.delete(ticket);
    return entry && entry.until > Date.now() ? store.findSession(entry.tokenHash) : null;
  };
  const cookie = { httpOnly: true, secure: production, sameSite: 'lax', path: '/' };
  const fail = (res, status, code, message) => res.status(status).json({ ok: false, error: { code, message } });
  const dummy = bcrypt.hash('not-a-real-password', 12);

  async function signIn(res, user, status) {
    const token = randomBytes(32).toString('base64url');
    await store.createSession({ tokenHash: hash(token), userId: user.id, expiresAt: new Date(Date.now() + WEEK) });
    res.cookie(COOKIE, token, { ...cookie, maxAge: WEEK });
    res.status(status).json({ ok: true, data: { id: user.id, username: user.username } });
  }

  const router = Router();
  const guard = (schema) => (req, res, next) => {
    if (!limit(`auth:${req.ip}`, { max: 10, windowMs: 60000 })) return fail(res, 429, 'RATE_LIMITED', 'Too many attempts. Wait a minute.');
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'INVALID_PAYLOAD', 'Check your details: username 3-20 letters, numbers or _; password at least 8 characters.');
    req.input = parsed.data;
    next();
  };

  router.post('/register', guard(registerSchema), async (req, res) => {
    const { username, email, password } = req.input;
    try {
      const user = await store.createUser({ username, email, passwordHash: await bcrypt.hash(password, 12) });
      await signIn(res, user, 201);
    } catch (error) {
      if (error.code !== 'P2002') throw error;
      fail(res, 409, 'ALREADY_EXISTS', 'That username or email is already used.');
    }
  });
  router.post('/login', guard(loginSchema), async (req, res) => {
    const user = await store.findUserByEmail(req.input.email);
    const match = await bcrypt.compare(req.input.password, user?.passwordHash ?? (await dummy));
    if (!user || !match) return fail(res, 401, 'UNAUTHENTICATED', 'Wrong email or password.');
    await signIn(res, user, 200);
  });
  router.get('/me', async (req, res) => {
    const session = await sessionFrom(req.headers.cookie);
    if (!session) return fail(res, 401, 'UNAUTHENTICATED', 'Please sign in.');
    res.json({ ok: true, data: session.user });
  });
  router.post('/socket-ticket', async (req, res) => {
    const session = await sessionFrom(req.headers.cookie);
    if (!session) return fail(res, 401, 'UNAUTHENTICATED', 'Please sign in.');
    if (!limit(`ticket:${session.user.id}`, { max: 30, windowMs: 60000 })) return fail(res, 429, 'RATE_LIMITED', 'Too many attempts. Wait a minute.');
    for (const [key, t] of tickets) if (t.until <= Date.now()) tickets.delete(key);
    const ticket = randomBytes(32).toString('base64url');
    tickets.set(ticket, { tokenHash: session.tokenHash, until: Date.now() + 30000 });
    res.json({ ok: true, data: { ticket } });
  });
  router.post('/logout', async (req, res) => {
    const session = await sessionFrom(req.headers.cookie);
    if (session) {
      await store.deleteSession(session.tokenHash);
      req.app.get('io')?.in(`session:${session.tokenHash}`).disconnectSockets(true);
    }
    res.clearCookie(COOKIE, cookie).json({ ok: true, data: null });
  });

  return { router, sessionFrom, redeem };
}
