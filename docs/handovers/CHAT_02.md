# Handover: Chat 2, Game core

## 1. Chat information
Responsibility: game rules that run without a browser or server.
Status: complete and verified on the owner's computer. Lab map layout awaits approval.

## 2. Work completed
ESLint upgraded (9.39.5 to 10.17.0, @eslint/js 10.0.1). Map format, map checker, movement, collision, field of view, Explorer view filter, test map, The Forgotten Laboratory v1.

## 3. Files
New: packages/game-core/{map,collision,movement,vision,maps,tests}/, apps/server/src/game/maps/, docs/MAP_FORMAT.md, this file.
Changed: package.json (ESLint; Node minimum 22.13, required by ESLint 10), package-lock.json, packages/game-core/index.js and package.json (depends on shared).
No files deleted. packages/shared and prisma/schema.prisma unchanged.

## 4. How to use it
Import from `@signal-lost/game-core`:
- `testMap`, `loadMap`, `validateMap`, `spawnPosition`, `createDoorStates`, `getRoomAt`, `tileAt`, `doorAt`, `ObjectType`
- `movePlayer({ map, doorStates, position, direction, sprint, dt })` returns `{ position, velocity }`
- `getVisionRadius({ flashlightOn, battery })`
- `getExplorerView({ map, doorStates, position, radius, collectedIds })` returns `{ visibleTiles, visibleObjects }`
Server only: `FACILITIES['forgotten-laboratory']` from apps/server/src/game/maps/index.js.

## 5. Decisions made in this chat
- Positions are in tiles, not pixels (pixels = tiles x 32). This applies to `position` in socket payloads.
- Hitbox is a 0.6 tile square. Only OPEN doors can be walked or seen through.
- A door tile is sent as DOOR_LOCKED, DOOR_CLOSED or DOOR_OPEN, and the door is also listed in visibleObjects with type DOOR (for its id).
- Object types live in game-core (shared was not changed).
- Sight uses the centre of the Explorer's tile.

## 6. Testing
`npm run lint` clean; `npm test` 33 of 33 pass (Linux, Node 22). Owner's Windows run, 14 December 2026: lint clean, 33 of 33 pass. npm allow-scripts notice for prisma and @prisma/engines still shown (Chat 4). Not run: db:validate (no schema change).

## 7. Not done, known limits
- No corner assist: entering a one-tile doorway needs reasonable alignment. Judge this by playing in Chat 3.
- Camera feeds (Chat 6), explored-tile memory (Chat 6).
- Opening doors, pickups, hazard damage, battery drain (Chat 8 mission rules; Chat 6 doors).
- npm audit: 4 high findings from the Prisma CLI, unchanged. Review in Chat 4.

## 8. Next chat: 3, Web client and renderer
Run npm test first. Use `testMap` only; never import apps/server from the web app. The web app needs its own package.json and browser ESLint globals. Review the menu and lobby mockups.

## 9. Progress
2 of 10 chats done. Remaining: 3 to 10. Roadmap unchanged.
