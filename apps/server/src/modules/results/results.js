// Saved mission results. You can only read the results of matches you played.
import { Router } from 'express';

export function createResults({ store, auth, limit }) {
  const router = Router();
  const fail = (res, status, code, message) => res.status(status).json({ ok: false, error: { code, message } });

  router.use(async (req, res, next) => {
    const session = await auth.sessionFrom(req.headers.cookie);
    if (!session) return fail(res, 401, 'UNAUTHENTICATED', 'Please sign in.');
    if (!limit(`results:${session.user.id}`, { max: 30, windowMs: 60000 })) return fail(res, 429, 'RATE_LIMITED', 'Too many requests. Wait a moment.');
    req.user = session.user;
    next();
  });

  router.get('/', async (req, res) => res.json({ ok: true, data: await store.listResults(req.user.id) }));

  // Someone else's match and a match that does not exist get the same answer.
  router.get('/:matchId', async (req, res) => {
    const result = await store.findResult(req.params.matchId, req.user.id);
    if (!result) return fail(res, 403, 'FORBIDDEN', 'You have no result for that match.');
    res.json({ ok: true, data: result });
  });

  return router;
}
