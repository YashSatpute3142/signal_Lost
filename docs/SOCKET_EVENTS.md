# Signal Lost: Socket.IO Contracts (v1)

## Rules
- The socket is authenticated by the session cookie. The server takes userId, role, room and match from it, never from a payload.
- Every client command (except player:input) carries `requestId` and gets an acknowledgement:
  `{ ok: true, requestId, data }` or `{ ok: false, requestId, error: { code, message } }`
- A repeated requestId returns the first result and does not run twice.
- All payloads are validated on the server.

## Lobby
| Event | From | Payload |
|---|---|---|
| room:create | client | { requestId, preferredRole? } |
| room:join | client | { requestId, code } |
| room:leave | client | { requestId } |
| player:select-role | client | { requestId, role } (resets ready) |
| player:ready | client | { requestId, ready } |
| game:start | host | { requestId } |
| room:created | server to sender | RoomState |
| room:player-joined / room:player-left | server to room | { userId, username } |
| room:updated | server to room | RoomState |
| game:started | server to each player | { matchId, role, difficulty } |
| room:select-difficulty | client (host) | { requestId, difficulty: EASY, HARD or DEATH }; lobby only; both players become not ready |

RoomState: `{ roomId, code, status, hostId, players: [{ userId, username, role, ready, connected }] }`

## Match
| Event | From | Payload |
|---|---|---|
| player:input | Explorer | { sequence, direction: {x,y}, sprint } with x, y in -1, 0, 1 |
| player:flashlight | Explorer | { requestId, on } |
| player:state | server | See views below; 20 per second |
| interaction:request | Explorer | { requestId, objectId } |
| interaction:cancel | Explorer | { requestId } (released E) |
| interaction:result | server to Explorer | { objectId, result, progress? } |
| door:unlock-request | Explorer | { requestId, doorId } |
| door:unlock-request | server to Operator of the same match | { doorId } |
| door:unlock | Operator | { requestId, doorId } |
| terminal:request | server to Operator | { terminalId, name } (Chat 8) |
| terminal:approve | Operator | { requestId, terminalId } (Chat 8) |
| door:updated | server, only to those allowed to see it | { doorId, state: LOCKED, CLOSED or OPEN } |
| camera:request | Operator | { requestId, cameraId } |
| camera:feed | server to Operator | { cameraId, online, tiles, entities } |
| facility:updated | server to Operator | { power, alarm, doors, cameras } |
| facility:alarm | server to room | { active } |
| objective:updated | server to room | { key, status } |
| mission:timer | server to room | { remainingMs, paused }; once per second |
| game:ended | server to room | { outcome, reason, score, durationMs, objectives, health, breakdown } (see Chat 8) |

## Views (never mixed)
Explorer player:state:
`{ sequence, tick, position, health, battery, flashlight, inventory, signal, visibleTiles: [{x,y,type}], visibleObjects: [{id,type,x,y}], roomId, discoveredRooms: [{id,name}] }`

Operator player:state:
`{ tick, explorer: { position, health, alive, roomId }, signal }`
The Operator gets the full map once, in session:restored.

The Explorer is never sent unseen tiles, unrevealed objects, camera data or the full map.

## Communication
| Event | From | Payload |
|---|---|---|
| radio:send | client | { requestId, content } (1 to 200 characters) |
| radio:message | server to room | { id, senderRole, content, sentAt } |
| radio:ack | recipient | { requestId, messageId } |
| radio:status | server to sender | { messageId, status } |
| signal:send | client | { requestId, type } |
| signal:received | server to room | { type, senderRole, position?, sentAt } |

Signal types: HELP, DANGER, NEED_POWER, OPEN_DOOR, FOUND_ITEM, FOLLOW_ROUTE, STOP, EXTRACTION_READY

## Voice
voice:join, voice:leave, voice:offer, voice:answer, voice:ice-candidate (relayed only between the two match players), voice:peer-ready. Voice is off when signal is CRITICAL.

## Session
| Event | From | Payload |
|---|---|---|
| session:resume | client | { requestId, matchId } |
| session:restored | server | Full snapshot for that role only |

## Rate limits (per user)
player:input 30/s; radio:send 5 per 10 s; signal:send 5 per 10 s; room:join 10 per minute.

## Error codes
UNAUTHENTICATED, FORBIDDEN_ROLE, INVALID_PAYLOAD, RATE_LIMITED, ROOM_NOT_FOUND, ROOM_FULL, ROLE_TAKEN, NOT_READY, MATCH_NOT_RUNNING, OUT_OF_RANGE, DOOR_POWER_REQUIRED, CARD_REQUIRED

## Added to the original plan
player:select-role, player:flashlight, interaction:cancel, radio:ack, radio:status

## Lobby behaviour (Chat 4, swap rule needs owner approval)
- player:select-role with a taken role swaps both roles if the other player is not ready; otherwise ROLE_TAKEN.
- A disconnected player is set to not ready and removed from the lobby after 60 s.
- Rooms expire 2 hours after the last lobby change.
- The swap rule was approved by the owner in Chat 5.

## Match behaviour (Chat 5)
- **game:start** (host only, room READY): creates the Match and both MatchPlayer rows, sets the room STARTED, then sends `game:started { matchId, role }` to each player and `room:updated` with status STARTED. Not the host: error FORBIDDEN. Not both ready: NOT_READY.
- **Resume flow.** On `game:started` the client sends `session:resume { requestId, matchId }`. The server answers with `session:restored` (a full snapshot for that role) to that socket. The server also sends `game:started` again whenever a player with a running match connects, so a refresh or a network drop always ends in a fresh snapshot.
- **session:restored, Explorer:** the Explorer `player:state` fields plus `role` and `matchId`. **Operator:** the Operator `player:state` fields plus `role`, `matchId` and `map: { id, name, version, tiles, rooms, doors: [{id,x,y,state}] }`. See Chat 6 below for cameras.
- **player:input** has no acknowledgement. The server uses at most one input per tick (20 per second), keeps at most 8 waiting and drops the rest. `sequence` must be higher than the last one received, otherwise the input is ignored. A payload with extra fields (for example a position) is ignored. Only the Explorer's most recent socket (the last one to send session:resume) is listened to. A direction of (0, 0) is never queued: standing still sends nothing.
- **player:state to the Explorer** is sent only when an input was used or something changed (flashlight), and carries `sequence`, the last input the server used. The client replays the inputs after that number on top of the server position (prediction and correction). **To the Operator** it is sent only when the Explorer moved or changed.
- **Chat 9:** `room:updated` has `difficulty`; `game:ended` has `difficulty` and a seventh breakdown line `DIFFICULTY_BONUS`; Explorer `player:state` and `session:restored` have `facing` (`up`, `down`, `left`, `right`). `visibleTiles` is only the flashlight beam plus the 1.5 tiles around the Explorer.
- **player:flashlight** { requestId, on }: Explorer only (FORBIDDEN_ROLE for the Operator). The change arrives in the next player:state.
- **Disconnects.** When a player's last socket closes, the match pauses (no movement for anyone) and `room:updated` (status STARTED) shows `connected: false` for them. They have 60 seconds (`GAME.RECONNECT_GRACE_MS`). If they return, the match continues. If not, it ends: `game:ended { outcome: ABANDONED, ... }` to both players, the Match becomes ABANDONED and the room COMPLETED.
- **room:leave during a match** ends the match for both players the same way (outcome ABANDONED).
- **room:create and room:join while in a match** are refused with ALREADY_IN_MATCH.
- Extra error codes used so far (strings, not yet in the shared enum): ALREADY_EXISTS, FORBIDDEN, SERVER_ERROR, ALREADY_IN_MATCH.
- Match events saved to MatchEvent: MATCH_STARTED, PLAYER_DISCONNECTED, PLAYER_RECONNECTED, MATCH_ABANDONED.

## Match behaviour (Chat 6)
- **interaction:request** { objectId }: Explorer only. The object must be visible now and within 1.6 tiles, otherwise OUT_OF_RANGE (the same answer for unknown ids). A door toggles OPEN/CLOSED; a door cannot close while the Explorer is in the doorway. The access card is picked up. Result: `interaction:result { objectId, result: OPEN | CLOSED | LOCKED | PICKED_UP }`.
- **door:unlock-request** { doorId }: Explorer only, for a locked electronic door they have seen. Forwarded to the Operator. Pending requests are kept until the door is unlocked.
- **door:unlock** { doorId }: Operator only, electronic doors only. CARD_REQUIRED until the Explorer has the card. The door becomes CLOSED. Sends door:updated and facility:updated; the Explorer gets door:updated only if the door is visible to them.
- **camera:request** { cameraId }: Operator only. Answers with camera:feed to that socket, and again whenever something changes, until another camera is chosen or the Operator disconnects. `entities` are {id,type,x,y}; type EXPLORER, DOOR or an object type, only when in the camera's sight.
- **facility:updated:** `{ power, alarm, doors: [{id,x,y,electronic,state}], cameras: [{id,online}] }`. Power and alarm change in Chat 8; cameras are online only while the power is on.
- **session:restored, Explorer:** adds `exploredTiles: [{x,y,type}]`, each tile as last seen.
- **session:restored, Operator:** `map.doors` adds `electronic`; adds `map.cameras: [{id,name,x,y}]` and `unlockRequests: [doorId]`. No items or hazards.
- New match events: ITEM_COLLECTED, DOOR_UNLOCKED.

## Match behaviour (Chat 7)
- radio:send answers { messageId, sentAt } (accepted, not yet delivered). radio:message goes to both players after the signal delay.
- radio:ack (recipient only) marks it delivered; the sender gets radio:status { messageId, status: DELIVERED }.
- session:restored adds radioLog: last 50, oldest first. { kind: radio, id, senderRole, content, sentAt, status } or { kind: signal, type, senderRole, position?, sentAt }.
- signal:send by role. Explorer: HELP, DANGER, NEED_POWER, OPEN_DOOR, FOUND_ITEM, EXTRACTION_READY. Operator: FOLLOW_ROUTE, STOP, DANGER. Otherwise FORBIDDEN_ROLE.
- voice:join answers { peerRole, initiator, peerJoined, iceServers }. When both joined, each gets voice:peer-ready { peerRole, initiator }.
- Server relays to the other player: voice:offer { sdp } (Explorer only), voice:answer { sdp } (Operator only), voice:ice-candidate { candidate }. voice:leave is sent to the peer as {}.
- New error codes: NOT_IN_VOICE, VOICE_UNAVAILABLE (signal CRITICAL).
- Voice events have their own limit: 100 per 10 s per user.

## Match behaviour (Chat 8)
Contract additions approved by the owner on 18 and 19 December 2026. The values and shapes are in `packages/shared` (`InteractionResult`, `ObjectiveKey`, `ScoreKey`, `EndReason`, `MatchEventType`, `EVENTS`).

**The mission, in order.** Find the access card, have the Operator unlock the security door, pass it (the power fails and a lockdown countdown starts), restart the generator, download two facility logs at terminals (the Operator approves each), find the extraction keycard, have the Operator unlock the extraction door, leave. Research samples are optional.

**interaction:request / interaction:result** `{ objectId, result, progress? }`, to the Explorer only.
| result | payload | when |
|---|---|---|
| OPEN, CLOSED | `{ objectId, result }` | a door changed |
| LOCKED | `{ objectId, result }` | a locked door, the generator while the power is on, a terminal before the power is back, or extraction while it is closed |
| PICKED_UP | `{ objectId, result }` | a card (any card), or a spare battery (used at once: +50%, never above 100%) |
| STARTED | `{ objectId, result, progress }` | a hold began (generator, or an approved terminal), progress 0; again every 250 ms while E is held; `progress` is 0 to 1 |
| CANCELLED | `{ objectId, result }` | E was released, the Explorer walked out of reach, the match paused, or the Explorer started something else |
| RESTORED | `{ objectId, result, progress: 1 }` | the generator finished: power is back |
| COLLECTED | `{ objectId, result }` | a research sample was taken, or a terminal's logs finished downloading |
| REQUESTED (new) | `{ objectId, result }` | the Explorer asked for terminal access; the Operator has been told, and asking again changes nothing |
| APPROVED (new) | `{ objectId, result }` | the Operator approved the terminal: hold E to download |
| EXTRACTED | `{ objectId, result }` | the Explorer left; `game:ended` follows |

- **Generator:** needs the power to be out and the generator not yet restarted. Hold E for 5 seconds (`EXPLORER.GENERATOR_HOLD_MS`), visible and within 1.6 tiles the whole time. Already restarted: INVALID_PAYLOAD.
- **Terminals:** work only once the power is back. E on an idle terminal sends `terminal:request` to the Operator and answers REQUESTED. After `terminal:approve`, E starts a 4 second hold (`EXPLORER.TERMINAL_HOLD_MS`) with the same STARTED, CANCELLED and COLLECTED answers as the generator. A cancelled hold keeps the approval. A downloaded terminal answers INVALID_PAYLOAD.
- **Research samples:** one E press each, once each; the object is then gone from every view, so a second request is OUT_OF_RANGE.
- **Cards:** every locked door names the card that opens it in the map (`requires`, default `access-card`). The Operator can unlock it only if the Explorer carries that card, otherwise CARD_REQUIRED ("The Explorer does not have the extraction keycard yet.").
- **Extraction:** one E press, only after the generator runs and every log is downloaded (otherwise LOCKED).
- **interaction:cancel** `{ requestId }`: Explorer only. Always `ok`, also when there is nothing to cancel. MATCH_NOT_RUNNING while paused or ended.

**terminal:request** `{ terminalId, name }`, server to the Operator, e.g. `{ terminalId: 'terminal-2', name: 'Server room terminal' }`. Unanswered requests are sent again after the Operator reconnects.
**terminal:approve** `{ requestId, terminalId }`, Operator only. INVALID_PAYLOAD if that terminal has no request waiting (including a second approval), FORBIDDEN_ROLE for the Explorer, MATCH_NOT_RUNNING when paused or ended. The Explorer gets `interaction:result` APPROVED.

**Objectives.** Keys: `GENERATOR`, `TERMINALS`, `RESEARCH_DATA` (optional), `EXTRACTION`. Statuses: LOCKED, AVAILABLE, IN_PROGRESS, COMPLETED, FAILED.
- `objective:updated` `{ key, status }`, and for the counted objectives TERMINALS and RESEARCH_DATA also `done` and `total`. It goes to both players.
- Start: GENERATOR LOCKED, TERMINALS LOCKED (0 of 2), RESEARCH_DATA AVAILABLE (0 of 3), EXTRACTION LOCKED.
- Power failure: GENERATOR AVAILABLE. Hold: IN_PROGRESS (back to AVAILABLE if cancelled). Generator restored: GENERATOR COMPLETED, TERMINALS AVAILABLE. A counted objective is IN_PROGRESS after its first item and COMPLETED after the last. Both logs and the generator done: EXTRACTION AVAILABLE. Extracted: EXTRACTION COMPLETED.
- FAILED only appears in `game:ended`. A facility with no terminals completes TERMINALS when the power is back.

**Mission clock and lockdown.** 20 minutes of match time (`GAME.MATCH_DURATION_MS`). `mission:timer { remainingMs, paused, lockdownMs }` goes to both players once per second, and at once when the match pauses or continues. `lockdownMs` is null, or the time left to restart the generator (`MISSION.LOCKDOWN_MS`, 4 minutes, starting at the power failure and ending when the generator runs). At zero the facility locks down and the mission fails (reason LOCKDOWN). The clock and the lockdown only count while both players are connected. When the clock reaches zero the mission fails (reason TIME_UP).

**Power failure.** Starts when the middle of the Explorer is east of `door-security` (settings in `game/missions/`). It happens once. Then: `facility:alarm { active: true }` to both, `facility:updated` to the Operator with `power: false, alarm: true` and every camera `online: false`, the radio signal is WEAK, and the Operator cannot unlock doors (DOOR_POWER_REQUIRED). Cameras answer with an empty feed `{ cameraId, tiles: [], entities: [] }`. When the generator is restored the same events say `active: false`, `power: true` and cameras online, and the signal returns to NORMAL. The alarm is on exactly while the power is out.

**Hazards.** The middle of the Explorer on a hazard tile: 25 damage, then 2 seconds of protection. Hazards do not block movement. Health 0 ends the mission (reason EXPLORER_DOWN).

**Flashlight battery.** Drains over 10 minutes of use; the flashlight switches itself off at 0. `player:state.battery` is whole percent.

**Radio signal.** CRITICAL within 3 tiles (`MISSION.CRITICAL_SIGNAL_RANGE`) of any hazard, measured from tile middle to tile middle; otherwise WEAK while the power is out; otherwise NORMAL. The server decides. When the signal turns CRITICAL, both players in voice get `voice:leave {}` and are removed from voice; voice events are refused with VOICE_UNAVAILABLE until the signal improves, and they have to join again.

**game:ended** (also for ABANDONED):
```
{ outcome: SUCCESS | PARTIAL_SUCCESS | FAILURE | ABANDONED,
  reason: EXTRACTED | TIME_UP | EXPLORER_DOWN | LOCKDOWN | ABANDONED,
  score, durationMs, health,
  objectives: [{ key, status, done?, total? }],   // always the four keys, in order; not completed = FAILED (ABANDONED: the status they had)
  breakdown: [{ key, points, earned, amount? }] }  // always six lines, in order
```
- Breakdown keys and points: GENERATOR 500; TERMINALS 150 per log (`amount` = logs); RESEARCH_DATA 100 per sample (`amount` = samples); ESCAPE 500; TIME_BONUS 1 per whole second left (`amount` = seconds); HEALTH_BONUS 3 per health point (`amount` = health). `score` is the sum of `points`. `earned: false` means 0 points. The most a mission can score is 500 + 300 + 300 + 500 + 1200 + 300.
- Failure keeps GENERATOR, TERMINALS and RESEARCH_DATA points for what was done. ESCAPE, TIME_BONUS and HEALTH_BONUS are 0 unless the Explorer escaped. ABANDONED scores 0 and is not saved as a result.
- Outcomes: SUCCESS = escaped with every research sample; PARTIAL_SUCCESS = escaped with fewer; FAILURE = time ran out, lockdown, or health reached 0.

**After the mission: back to a lobby.** A room can only hold one match, so when a mission ends (not when it is abandoned) the server makes a new room for the same two players with the same roles and host, nobody ready, status FULL and a new room code. Order of events to each player: `game:ended`, `room:updated` for the finished room (status COMPLETED), then `room:updated` for the new room. From then on the normal lobby events apply: `player:select-role` (swap), `player:ready`, `game:start` (host), `room:leave`. If one player leaves, the other stays in the new room, now WAITING_FOR_PLAYERS and host.

**Reconnect.** Nothing resets. After `session:restored` the server sends that socket `objective:updated` for each objective (with counts), `mission:timer`, `facility:alarm`, and (Operator) `facility:updated` and any unanswered `terminal:request`. Inventory and health are in `session:restored`.

- Match events saved to MatchEvent: POWER_FAILED, POWER_RESTORED (payload `{ remainingMs }`), TERMINAL_APPROVED (`{ terminalId }`), TERMINAL_DOWNLOADED (`{ terminalId, remainingMs }`), MISSION_ENDED (the whole `game:ended` payload). ITEM_COLLECTED is recorded for cards, samples and batteries.
- A finished mission sets Match to COMPLETED (success, partial) or FAILED, the room to COMPLETED, and saves MatchResult and one ObjectiveProgress per objective.
