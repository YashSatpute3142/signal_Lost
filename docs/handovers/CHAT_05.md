# Handover: Chat 5, Real-time multiplayer

## 1. Status
Built and tested in the assistant's sandbox (Linux, Node 22). Lint is clean; 79 tests pass and 3 optional database tests are skipped. A two-browser run (real server, real screens, in-memory database) worked: start, walking, refresh, pause. **Not yet run on the owner's Windows PC with MySQL.** The new MySQL code (section 6) could not be run in the sandbox.

## 2. Done
- Host starts the game (`game:start`): Match and both MatchPlayer rows are created, room becomes STARTED, a Facility row is created on first use.
- Authoritative match loop: 20 ticks per second, one input used per tick, input queue, sequence numbers.
- Role filtering base: the Explorer gets only its own state and visible tiles, the Operator gets the layout and the Explorer's position.
- Client prediction and correction for the Explorer, using only the tiles the server sent.
- Disconnect and 60-second return: the match pauses, the player can return (also after a refresh) and gets a full snapshot; otherwise the match ends as ABANDONED.
- Leaving during a match ends it for both players.
- After a server restart, matches left RUNNING in the database are closed.
- Cleanup job for expired sessions and rooms (the open item from Chat 4).
- Screens: Start button in the lobby, Explorer screen, a temporary Operator screen (layout and a marker), result screen, "Return to your match" link on the menu.

## 3. Files
New: apps/server/src/{game/engine/{loop,simulate}.js, game/state/match-state.js, modules/sessions/sessions.js, database/cleanup.js}; apps/server/tests/{match,loop,cleanup,prisma-store}.test.js, tests/helpers.js; apps/web/src/game/{Match.jsx, known-map.js, prediction.js}; apps/web/tests/prediction.test.js; scripts/test-db.js; docs/handovers/CHAT_05.md.
Changed: apps/server/src/{app.js, server.js, realtime/gateway.js, modules/rooms/rooms.js, database/store.js}; apps/server/tests/memory-store.js; apps/web/src/{main.jsx, pages.jsx, socket/session.js, features/lobby/Lobby.jsx}; apps/web/tests/{lobby,pages}.test.jsx; package.json (script `test:db`); docs/{SOCKET_EVENTS,ARCHITECTURE,DATABASE}.md.
Unchanged: packages/, prisma/schema.prisma (no new migration), the map file.
No new packages.

## 4. Setup and run (Windows)
1. `npm run lint` and `npm test` (expect 79 passed, 3 skipped).
2. Optional, checks the new MySQL code: with MySQL running and the game server stopped, `npm run test:db` (expect 3 passed). It creates its own `dbtest...` users and removes them.
3. Terminal 1: `npm run dev:server`. Terminal 2: `npm run dev`.
4. Normal window and private window, two accounts. Create game, join, both Ready, the host presses Start game.
5. Explorer: WASD or arrows, Space sprint, F flashlight. Operator: sees a white marker move on the layout.
6. Things to try: refresh the Explorer (you come back at the same spot); close one tab (the other shows PAUSED); wait 60 s (both see "Mission ended"); press LEAVE MATCH.

## 5. How it works
- Browser sends `player:input` only while a direction key is held. The server puts it in a queue (max 8) and uses one per tick, so nobody can move faster than the tick rate, whatever they send. Wrong shapes, old or repeated sequence numbers and extra fields are ignored.
- The Explorer's browser moves at once, remembers the inputs the server has not used yet, and when the server answers it replays them on top of the server position. Small differences are ignored, medium ones fade out, big ones snap.
- Fast data (positions) lives outside React state, so the page does not re-render 20 times a second.
- The server sends a state only when something changed. Standing still costs nothing.
- Measured for one match on the sandbox: median 0.01 ms per tick, 0.32 ms at the 99th percentile, about 1.7 KB per Explorer update.

## 6. Tests
Sandbox: lint clean; 79 passed, 3 skipped (was 46 on the owner's PC). New server tests (real server and sockets, in-memory store): start rules, roles, no map in the Explorer snapshot, movement equals game-core, walls and closed doors, fake position, bad sequence numbers, input flood, flashlight and its role check, pause, return with the same position, abandon after the grace time, leave, second tab, wrong match, restart recovery, tick loop timing, cleanup job. New web tests: prediction and correction, known-map movement equals the real map, door states, Start button, menu link.
**Not tested by the assistant:** `database/store.js` new functions (startMatch, endMatch, addMatchEvent, abandonOrphans, deleteExpired) against real MySQL, because Prisma's engine cannot be downloaded in the sandbox. `npm run test:db` covers them; please run it.
Not measured: real network delay between two computers.

## 7. Warnings reviewed
- Closed doors still block, and the Explorer cannot open them until Chat 6. On the real map the Explorer can only walk the entry corridor for now. (The map file was not changed.)
- At the edge of the light the fog can look slightly late while walking, because the Explorer draws itself ahead of the server's tiles. It is cosmetic.
- There is no mission timer, scoring or results yet (Chat 8). The match only ends by abandon.
- Two tabs of one player: the newest tab controls the Explorer.
- Contract additions, all documented in SOCKET_EVENTS.md: `game:started` is also sent when a player reconnects; `room:leave` during a match ends it; error codes ALREADY_IN_MATCH and FORBIDDEN; the Operator snapshot carries the layout but no objects or cameras. These keep the existing events and shapes; please confirm them.

## 8. Open
- Run section 4 on the Windows PC, including `npm run test:db`.
- Confirm the contract additions in section 7.
- Look at the temporary Operator screen (the real one is Chat 6).
- Possible later saving, needs approval because it changes the contract: send only changed tiles instead of the whole view.

## 9. Next: Chat 6, Explorer and Operator
Both game screens, full Operator map, explored-tile memory, room discovery, cameras, electronic door control and unlock requests. Door opening for the Explorer and `door:updated` start here (bump `doorVersion` in match state when a door changes). Replace `OperatorScreen` in apps/web/src/game/Match.jsx.

## 10. Progress
5 of 10 chats done. Roadmap unchanged.
