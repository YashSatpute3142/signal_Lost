# Chat 6 handover: Explorer and Operator screens

**Status: finished. Tested on the owner's Windows PC on 17 December 2026; no screen changes requested.**

## 1. Owner decisions
1. Temporary Operator screen replaced completely.
2. No "changed tiles only" for now; full updates stay.
3. Only the access card can be picked up. No inventory or general pickups.
4. Operator map: walls, room names, doors, cameras, Explorer. Items and hazards only through cameras.
5. Server forwards `door:unlock-request { doorId }` to the Operator.
6. Server remembers explored tiles and entered rooms; only the Explorer gets them.

## 2. Built
- Explorer: health, battery, card, current room, rooms found, dim explored areas, [E] prompts.
- Operator: blueprint map, 5 cameras, electronic door control with request alert, Explorer status.
- Server: door open/close, card pickup, unlock with card check, camera feeds, exploration memory.

## 3. Contract changes
See `docs/SOCKET_EVENTS.md`, "Match behaviour (Chat 6)". No new event names, no database change or migration.

## 4. Setup and test (Windows)
1. `npm install`, then `npm run lint` and `npm test` (expect 86 passed, 3 skipped).
2. With MySQL80 running and the game server stopped: `npm run test:db` (expect 3 passed).
3. Terminal 1: `npm run dev:server`. Terminal 2: `npm run dev`. Normal and private window, two accounts.
4. Explorer: open the security office door [E], take the card, go to the east end of the corridor, press [E].
5. Operator: check the request, watch cameras 1 and 2, press "Unlock door".
6. Explorer: press [E] to open. Refresh: card and explored areas stay.

## 5. Tests
- `apps/server/tests/roles.test.js`: two-player card and door flow, role/data/range checks, requests stay in their match, Operator sees no items, reconnect memory.
- `apps/web/tests/roles.test.jsx`: E key actions and Operator screen.
- Browser run with two players (in-memory store, Linux, Node 22).

Owner's PC (Windows, MySQL): lint clean, `npm test` 86 passed and 3 skipped, `npm run test:db` 3 passed, two-player play test reported working.

## 6. Limitations
- The access card is just outside camera 2's range, so only the Explorer can find it (map unchanged).
- Doors are named by the rooms beside them.
- The Operator's chosen camera is re-opened after a network drop but not after a page refresh.
- Power, alarm, generator, hazards' damage, objectives, timer: Chat 8. Radio: Chat 7.
- `npm audit` findings from earlier chats were not changed.

## 7. Open
- Nothing from Chat 6. Next: Chat 7 (radio).
