# Database

Schema: `prisma/schema.prisma` (MySQL, Prisma 6).

- `RoomMember` holds lobby role and ready status; `MatchPlayer` records the started match.
- `Session` stores hashed session tokens.
- Facility layouts are versioned JSON files; the database stores id, name and version.
- The two-player limit must be checked inside a transaction.

## Chat 5 additions (no schema change, no new migration)
- `game:start` runs in one transaction: it locks the room, checks it, creates the `Facility` row if it is missing (id, name, version of the map file), creates the `Match` with its two `MatchPlayer` rows and sets the room to STARTED.
- A match that ends early sets `Match.status = ABANDONED` and `endedAt`, and the room to COMPLETED. Results (`MatchResult`, score) come in Chat 8.
- `MatchEvent` keeps meaningful events only (start, disconnect, reconnect, abandon). Movement is never saved.
- When the server starts, matches still marked RUNNING or PAUSED are set to ABANDONED, because the live state only exists in memory.
- Cleanup job (`apps/server/src/database/cleanup.js`): at start and every 10 minutes it deletes expired `Session` rows and rooms whose `expiresAt` has passed and that never became a match. Rooms with a match stay as history.
- Optional database test: `npm run test:db` (see `apps/server/tests/prisma-store.test.js`).
