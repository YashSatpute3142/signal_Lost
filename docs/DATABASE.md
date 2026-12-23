# Database

Schema: `prisma/schema.prisma` (MySQL, Prisma 6).

- `RoomMember` holds lobby role and ready status; `MatchPlayer` records the started match.
- `Session` stores hashed session tokens.
- Facility layouts are versioned JSON files; the database stores id, name and version.
- The two-player limit must be checked inside a transaction.

## Chat 5 additions (no schema change, no new migration)
- `game:start` runs in one transaction: it locks the room, checks it, creates the `Facility` row if it is missing (id, name, version of the map file), creates the `Match` with its two `MatchPlayer` rows and sets the room to STARTED.
- A match that ends early sets `Match.status = ABANDONED` and `endedAt`, and the room to COMPLETED. Finished missions are saved as described under Chat 8.
- `MatchEvent` keeps meaningful events only (start, disconnect, reconnect, abandon, items, doors, power, mission end). Movement is never saved.
- When the server starts, matches still marked RUNNING or PAUSED are set to ABANDONED, because the live state only exists in memory.
- Cleanup job (`apps/server/src/database/cleanup.js`): at start and every 10 minutes it deletes expired `Session` rows and rooms whose `expiresAt` has passed and that never became a match. Rooms with a match stay as history.
- Optional database test: `npm run test:db` (see `apps/server/tests/prisma-store.test.js`).

## Chat 8 additions (no schema change, no new migration)
- A finished mission (extraction, time up, Explorer down) is saved in one transaction (`store.finishMatch`): `Match.status` COMPLETED (success or partial) or FAILED, `endedAt`, the room COMPLETED, one `MatchResult` (`outcome`, `score`, `duration` in milliseconds of match time) and one `ObjectiveProgress` per objective.
- `Objective` rows (`facilityId` + `key`, title, description, `isOptional`) are created the first time a mission is saved and reused afterwards.
- The score breakdown, health and the end reason are stored in the `MISSION_ENDED` `MatchEvent` payload. `GET /api/results/:matchId` reads them from there.
- Abandoned matches still have no `MatchResult`.
- `Match.roomId` is unique, so a room holds one match. "Play again" therefore makes a **new** `GameRoom` row (new code, same host, same players and roles, nobody ready) and leaves the finished one as the match's history. No migration for that. Chat 9 adds one column: `GameRoom.difficulty` (enum EASY, HARD, DEATH, default EASY), migration `20261221120000_room_difficulty`. "Play again" copies it to the new room.
- Database test: `npm run test:db` now also saves a finished mission, reads it back and checks that outsiders get nothing.

