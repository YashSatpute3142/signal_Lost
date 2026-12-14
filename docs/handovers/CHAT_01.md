# Handover: Chat 1, Blueprint and foundation

## 1. Chat information
Responsibility: settle rules and contracts, create the project skeleton.
Status: complete, except items in section 7. Verified on the owner's computer.

## 2. Work completed
Game rules, art direction (bunker interface, blueprint Operator map), socket and REST contracts, Prisma schema, shared package, lint and test setup.
Decisions: research data optional; JSON facility files; cookie sessions; real maps server-only; Prisma 6; zod 4 for validation; npm workspaces; ES modules.

## 3. Project structure
New: package.json, package-lock.json, eslint.config.js, .gitignore, .env.example, README.md, packages/shared/, packages/game-core/ (empty entry point), prisma/schema.prisma, docs/ (GAME_RULES, ART_GUIDE, SOCKET_EVENTS, API, ARCHITECTURE, DATABASE). No files deleted. apps/web and apps/server have no package.json yet.

## 4. Technical details
- Import everything from `@signal-lost/shared`: enums, GAME, EXPLORER, RADIO, SCORE, RATE_LIMITS, EVENTS, socketSchemas, registerSchema, loginSchema.
- socketSchemas is keyed by event name, client-to-server only. Use safeParse on the server.
- REST endpoints: docs/API.md. Events and payloads: docs/SOCKET_EVENTS.md.
- Database: no migrations yet (Chat 4).
- Environment variables: DATABASE_URL, PORT, FRONTEND_URL, SESSION_SECRET. STUN/TURN and VITE_ variables are added by Chats 7 and 3.

## 5. Integration
Chat 2 builds movement, collision, vision and maps using EXPLORER and GAME constants. Export from packages/game-core/index.js. Game-core must not contain the real facility map.

## 6. Testing
Requires Node 22.12 or newer (Vitest 5). Commands: npm install, npm run lint, npm test, npm run db:validate (needs .env).
Vitest 5 (Node 22.12 or newer). Results in Claude's Linux environment (Node 22): lint clean; 5 of 5 tests pass; schema valid with Prisma's 6.x WASM validator.
Owner's results on Windows (Node 24.18.0), 13 December 2026: lint clean, 5 of 5 tests pass, `prisma validate` reports the schema valid.
Not tested: a real database.
Warnings seen: ESLint 9.39.5 is deprecated (upgrade at the start of Chat 2); npm allow-scripts notice for prisma and @prisma/engines (check in Chat 4).
npm audit reports 4 high findings, all from the Prisma CLI (development tool). Do not run `npm audit fix --force`, it moves to Prisma 7. Review in Chat 4.

## 7. Incomplete work
- Mockups of menu and lobby screens (only style boards exist). Review in Chats 3 and 4.
- Facility layout data (Chat 2).

## 8. Next chat
Read the project plan, rules, roadmap and this file. Run npm test first. Implement only packages/game-core (except mission rules) and apps/server/src/game/maps. Do not change packages/shared or the schema without approval. First step: upgrade ESLint and @eslint/js to a supported version and rerun lint and tests (small root config change), then agree the map file format.

## 9. Progress
Done: 1 of 10. Next: Chat 2, Game core. Remaining: 2 to 10. Roadmap unchanged.
