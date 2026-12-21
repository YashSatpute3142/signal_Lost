# Chat 8: Mission engine (19 December 2026, second round added the same day)

Status: built and tested. **Screens are waiting for the owner's approval** (17 screenshots shown on 19 December 2026). Do not treat the UI as final until that is recorded here.

## Built
Round 1 (approved by the owner on his PC: lint clean, 148 tests):
- Mission state machine in `packages/game-core/mission-rules/`, score and outcome, hazards and radio signal, 20-minute match clock (paused while a player is away), power failure at the security door, alarm, cameras off, generator hold, spare batteries used at once, hazards, flashlight drain, Critical radio near hazards (voice cut), server-authoritative ending, saved results, `GET /api/results`, reconnect keeps everything.
- Fix from Chat 7: missing `STUN` import in `server.js`.

Round 2 (the owner said the mission was too simple and that players should return to a lobby):
- **Lockdown countdown:** 4 minutes from the power failure to restart the generator, shown to both players next to the clock. At zero the mission fails (reason LOCKDOWN).
- **Terminal task:** two terminals (Break room, Server room), working only once the power is back. The Explorer asks, the Operator approves in a new "Terminal requests" panel, then the Explorer holds E for 4 seconds. Unanswered requests survive an Operator reconnect.
- **Three research samples** (Research lab, Storage, Maintenance next to a hazard), optional. SUCCESS needs all three.
- **Second keycard** in the Server room. The extraction bay door is now locked and electronic and needs it; the Operator unlocks it. Locked doors name their card in the map (`requires`).
- Four objectives with counts (generator, logs 0/2, samples 0/3, extraction). Extraction opens after the generator and both logs.
- Score: 500 generator + 150 per log + 100 per sample + 500 escape + 1 per second left + 3 per health point (most: 3100). A failed mission keeps the points for what was done.
- **Play again:** after a mission the results screen has "Play again" and "Leave game". Play again goes to a lobby with the same two players (roles chosen there as before: swap, ready, host starts). Leave game leaves the room and goes to the menu; the other player waits in the lobby alone. An abandoned mission has "Back to lobby" instead.
- Map version 2 (`forgotten-laboratory.v1.json` keeps its file name, `version: 2`).
- The Explorer's browser lets go of a hold at once if the server starts one while E is not down.

## Contracts
See docs/SOCKET_EVENTS.md ("Match behaviour (Chat 8)"), docs/API.md, docs/DATABASE.md. Approved by the owner: round 1 list (18 December) and, by choosing the four mission options and the lobby flow, the changes those need (19 December).

Added in round 2: objective key `TERMINALS`; `done` and `total` on `objective:updated`; `lockdownMs` on `mission:timer`; `interaction:result` values `REQUESTED` and `APPROVED`; events `terminal:request` (server to Operator) and `terminal:approve` (Operator); `ScoreKey.TERMINALS` and six breakdown lines; match events `TERMINAL_APPROVED`, `TERMINAL_DOWNLOADED`; map door field `requires`.

**Past the owner's list, to be confirmed:**
- `game:ended` now has `reason` (EXTRACTED, TIME_UP, EXPLORER_DOWN, LOCKDOWN, ABANDONED) so the results screen can say why a mission ended.
- Round 1: `interaction:result` value `CANCELLED`; `voice:leave` to both players when the signal turns Critical; existing events re-sent after `session:restored`.
- **Play again makes a new room (new code).** `Match.roomId` is unique in the database, so one room can only hold one match. To keep the same room code the database would need a migration (drop the unique), which was not done. The finished room stays as history.

## Environment
No new variables. Test-only options of `createApp`: `matchDurationMs`, `lockdownMs`.

## Test results
- Linux copy (Node 22): lint clean, 177 passed, 6 database tests skipped.
- New or changed: game-core score, phases, map checker (cards, `requires`, counts); 38 engine tests (terminals, lockdown, keycard door, samples, holds); a full playthrough of the real map (card, door, generator, two logs, keycard, three samples, extraction) taking about 83 seconds of walking; socket tests for the whole mission with reconnects of both players, the lockdown, the clock, saved results, and the fresh lobby (including starting a second mission and leaving); web tests for prompts, clock, lockdown, objectives, results and the Operator panel.
- Real browsers (headless Chromium, real server, real Vite app): a whole mission with the Explorer pressing E and the Operator clicking Approve and Unlock, ending in Play again and the new lobby; and a lockdown failure. 17 screenshots.
- Not run here: `npm run test:db` (needs MySQL80; two tests are new or changed: saved results, and the new room after a mission), real audio, two devices.

## Open (carry into Chat 9)
- [ ] Owner feedback on the screens (screenshots 01 to 17)
- [ ] `npm run test:db` on MySQL80
- [ ] Real audio and two-device test (docs/TWO_DEVICE_TEST.md), still open from Chat 7
- [ ] Commit and tag chat-08-done (and chat-07-done if not done)

## Limitations
- A direct run is about 85 seconds of walking; with coordination a first game will take longer. The clock (20 minutes) and lockdown (4 minutes) are starting values (GAME_RULES.md); tune after playtesting.
- The Operator column is tall now (objectives, terminal requests, cameras, doors). On a screen under about 900 pixels high the page scrolls; requests are at the top. The camera picture was made smaller to help.
- The results screen is also taller than 800 pixels; it scrolls.
- The clock counts server ticks (50 ms each), so a slow server makes the match slightly longer, never shorter.
- The results screen comes from `game:ended`; refreshing it returns the player to the menu. The data stays readable through `/api/results`; no screen uses it yet.
- If a player never presses Play again or Leave, the new room stays until it expires (2 hours) like any lobby.
- Art, sound, alarm audio and polish are Chat 9.
