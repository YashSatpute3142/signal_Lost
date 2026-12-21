# Architecture

- `apps/web`: React + Vite, Canvas 2D, Tailwind, Zustand
- `apps/server`: Node.js, Express, Socket.IO, Prisma
- `packages/shared`: enums, constants, event names, validation
- `packages/game-core`: pure game rules

## Rules
- The server owns all game state. Clients send commands only.
- Each role gets its own payload. Real maps stay in `apps/server/src/game/maps/`.
- Active match state is in server memory; meaningful events and results go to MySQL.
- ES modules only. Redis only when more than one server is needed.

## Real-time match (Chat 5)
```
Browser ──player:input (20/s, only while moving)──▶ gateway ──▶ sessions (input queue, 1 per tick)
                                                                  │
                                       loop (every 50 ms) ──▶ advance(): game-core movePlayer
                                                                  │
Explorer ◀── player:state (own view only) ───────────────────────┤
Operator ◀── player:state (Explorer position only) ──────────────┘
```
- `modules/sessions/sessions.js` owns every running match: state, input queues, pause and the 60 s return window.
- `game/engine/loop.js` is one drift-correcting loop for all matches; it only runs while a match exists.
- `game/engine/simulate.js` advances one tick; `game/state/match-state.js` builds what each role may see. Neither touches sockets or the database.
- The Explorer's browser predicts its own movement with the same game-core rules, using only the tiles the server sent (`game/known-map.js`, `game/prediction.js`). The server's answer carries `sequence`, so the browser keeps the inputs the server has not used yet and replays them. Differences smaller than 0.02 tiles are ignored; larger ones fade out over about 80 ms; 1.5 tiles or more snap.
- Live data is kept outside React state (`live` in `socket/session.js`), so the page does not re-render 20 times a second.
- Measured on the Linux test machine for one match: a tick (move, build both views, convert to JSON) takes a median of 0.01 ms and 0.32 ms at the 99th percentile; the very first tick took 12 ms while the code warmed up. An Explorer update is about 1.7 KB, so about 34 KB per second while walking and nothing while standing still. `sessions.stats()` reports `lastTickMs` and `maxTickMs` for the live server.

## Chat 6
- Rules for doors and the card are in `apps/server/src/game/systems/doors.js`; camera pictures in `cameras.js`. Both only change or read match state.
- Screens: `apps/web/src/features/explorer` and `features/operator`; shared parts in `apps/web/src/game/match-ui.jsx`.
- Explored tiles, visited rooms and unlock requests live in match memory, so they end with the match or a server restart.

## Chat 8: mission engine
- `packages/game-core/mission-rules/`: pure rules. The mission state machine (`phases.js`), score and outcome (`score.js`), hazard contact and radio signal (`hazards.js`).
- `apps/server/src/game/missions/`: settings for one facility (which door cuts the power).
- `apps/server/src/game/systems/mission.js`: what happens every tick (power failure, hazards, battery, generator hold, signal). It changes the match state and returns events. `systems/interactions.js` handles the E key. Neither touches sockets or the database.
- `modules/sessions/sessions.js` turns those events into messages and saved events, runs the clock, and ends and saves the mission (`finish`).
- `modules/results/results.js`: `GET /api/results`.
- Web: `features/mission/` (clock, objectives, notices), `features/results/ResultsScreen.jsx`. The store (`socket/session.js`) keeps `mission`, `hold` and `notice`.
- Second round: `game/systems/mission.js` also runs the lockdown and generalized holds (generator, terminals); `game/systems/interactions.js` handles terminals, samples and cards. `modules/rooms/rooms.js` has `reopen` (the next lobby), which `sessions.finish` calls; the gateway moves both players' sockets into the new room (`out.moveRoom`). Map doors can name their card with `requires` (checked by `validateMap`).
