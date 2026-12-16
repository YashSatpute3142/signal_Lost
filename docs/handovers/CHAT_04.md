# Handover: Chat 4, Backend, accounts and lobby

## 1. Status
Built and run on the owner's Windows PC with MySQL 8. Main goal met: two browsers in one room, different roles, both ready (15 December 2026).

## 2. Done
Express server, register/login/logout/me, session cookies, Socket.IO sign-in, create/join/leave, two-player limit, roles, ready status, sign-in and lobby screens, local database file (MySQL, approved by the owner in place of PostgreSQL).

## 3. Files
New: apps/server/{package.json, src/{app.js, server.js, database/, middleware/, modules/auth, modules/rooms, realtime/}, tests/}, apps/web/src/{socket/, features/auth, features/lobby}, apps/web/tests/lobby.test.jsx, docker-compose.yml.
Changed: package.json (dev:server, db:up, db:migrate), package-lock.json, apps/web (package.json, main.jsx, pages.jsx, styles.css, vite.config.js, tests/pages.test.jsx), docs/API.md, docs/SOCKET_EVENTS.md.
Also changed: prisma/schema.prisma (MySQL provider, longer email and objective description), .env.example. Unchanged: packages/.

## 4. Setup (Windows)
1. `npm install`
2. Copy `.env.example` to `.env`; set SESSION_SECRET to a random value (32+ characters).
3. Use a local MySQL 8 and put its password in DATABASE_URL (mysql://root:PASSWORD@localhost:3306/signal_lost), or start Docker Desktop and run `npm run db:up`.
4. `npm run db:migrate -- --name init` (creates prisma/migrations; commit it).
5. Terminal 1: `npm run dev:server`. Terminal 2: `npm run dev`.
6. Open http://localhost:5173 in a normal window and a private window, with two accounts.

## 5. How it works
- The browser talks to port 5173; Vite forwards /api and /socket.io to 4000.
- Room commands run one at a time (one server only); each change is a locked database transaction.
- The server reads the user from the cookie, never from a payload.

## 6. Tests
Owner's PC (Windows, Node 24.18.0): lint clean, 46 of 46, migration `init` applied to MySQL, register/sign-in, create, join, ready and the swap refusal while the other player is ready all seen working.
Server tests use tests/memory-store.js, so database/store.js has no automated test.
Not yet checked: successful swap, refresh returning to the room, disconnect removal after 60 s, room expiry.

## 7. Warnings reviewed
- npm audit: 4 high (deepmerge-ts, effect), all reached through the Prisma CLI, which only reads this project's own config. Not used to handle player input. Accepted; `--force` would move to Prisma 7. `npm audit --omit=dev` still lists them because @prisma/client links to prisma. Recheck in Chat 10.
- allow-scripts: prisma, @prisma/engines and @prisma/client run install scripts to fetch or generate database code. List with `npm approve-scripts --allow-scripts-pending`; approve only known names.

## 8. Open
- Approve the role swap rule (SOCKET_EVENTS.md).
- Check swap and refresh in the browser.
- Commit prisma/migrations/ to Git.
- Expired sessions and rooms are not deleted from the database yet.

## 9. Next: Chat 5, Real-time multiplayer
Add game:start in realtime/ and modules/sessions/; create Match and MatchPlayer (needs a Facility row), set room STARTED. Start only after section 8 and the Windows run.

## 10. Progress
3 chats done; Chat 4 is complete once section 8's approval and checks are done. Roadmap unchanged.
