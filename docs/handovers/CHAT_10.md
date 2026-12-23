# Chat 10: Release (23 December 2026)

Status: release files built and tested in the sandbox. **Not yet online.** The owner runs the steps below and docs/DEPLOY.md.

## Owner decisions
Free hosting: Vercel (web), Render (server), Aiven (MySQL), Cloudflare (TURN), free addresses. The owner said to choose "free and best"; this was taken as approval of the login ticket, the database health check, the new settings and Playwright.
Assumed, to confirm: no sound changes; private GitHub repository is fine; two-device voice test not yet done.

## Built
- One-use 30 s socket ticket (`POST /api/auth/socket-ticket`), used when `VITE_SERVER_URL` is set.
- `/api/health` checks the database (503 if down). JSON log line for refused or failed requests. Basic security headers.
- `TRUST_PROXY`, `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`; short-lived Cloudflare TURN passwords with STUN fallback.
- `npm start`, Dockerfile, .dockerignore, vercel.json, docs/DEPLOY.md, Playwright test (`npm run test:e2e`).
- No screen, database schema or socket event changes.

## Test results (Linux sandbox, Node 22)
- Lint clean; 234 passed, 7 skipped (database). Web build succeeds.
- Load test: 10 matches, slowest tick 7.6 ms (limit 50). In-memory store, one machine: says nothing about Render's free server or network delay.
- Browser test: two players, web and server on different ports, ticket sign-in, match started.
- `npm audit`: 4 high, as before (Prisma CLI). The Docker image includes the CLI to run migrations.

## Not tested
Docker build, `npm run test:db`, Render, Vercel, Aiven TLS, real Cloudflare keys, two devices, packet loss, the right `TRUST_PROXY` value.

## Known limits
- Free Render sleeps when idle; a restart or deploy ends running matches.
- Tickets and rate limits live in memory: one server only.
- The browser test covers sign-up to match start, not a full mission.
- A request sent straight to Render could fake its address and get round the per-address login limit.

## Still to do
- [ ] DEPLOY.md steps and its checks
- [ ] Two-device voice test
- [ ] Commit, tag chat-10-done

This is the last roadmap chat.
