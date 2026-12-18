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
| game:started | server to each player | { matchId, role } |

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
| door:updated | server, only to those allowed to see it | { doorId, state: LOCKED, CLOSED or OPEN } |
| camera:request | Operator | { requestId, cameraId } |
| camera:feed | server to Operator | { cameraId, online, tiles, entities } |
| facility:updated | server to Operator | { power, alarm, doors, cameras } |
| facility:alarm | server to room | { active } |
| objective:updated | server to room | { key, status } |
| mission:timer | server to room | { remainingMs, paused }; once per second |
| game:ended | server to room | { outcome, score, durationMs, objectives, health } |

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
- **player:flashlight** { requestId, on }: Explorer only (FORBIDDEN_ROLE for the Operator). The change arrives in the next player:state.
- **Disconnects.** When a player's last socket closes, the match pauses (no movement for anyone) and `room:updated` (status STARTED) shows `connected: false` for them. They have 60 seconds (`GAME.RECONNECT_GRACE_MS`). If they return, the match continues. If not, it ends: `game:ended { outcome: ABANDONED, ... }` to both players, the Match becomes ABANDONED and the room COMPLETED.
- **room:leave during a match** ends the match for both players the same way (outcome ABANDONED).
- **room:create and room:join while in a match** are refused with ALREADY_IN_MATCH.
- Extra error codes used so far (strings, not yet in the shared enum): ALREADY_EXISTS, FORBIDDEN, SERVER_ERROR, ALREADY_IN_MATCH.
- Match events saved to MatchEvent: MATCH_STARTED, PLAYER_DISCONNECTED, PLAYER_RECONNECTED, MATCH_ABANDONED.

## Match behaviour (Chat 6)
- **interaction:request** { objectId }: Explorer only. The object must be visible now and within 1.6 tiles, otherwise OUT_OF_RANGE (the same answer for unknown ids). A door toggles OPEN/CLOSED; a door cannot close while the Explorer is in the doorway. The access card is picked up. Result: `interaction:result { objectId, result: OPEN | CLOSED | LOCKED | PICKED_UP }`. interaction:cancel is not used yet (hold actions come in Chat 8).
- **door:unlock-request** { doorId }: Explorer only, for a locked electronic door they have seen. Forwarded to the Operator. Pending requests are kept until the door is unlocked.
- **door:unlock** { doorId }: Operator only, electronic doors only. CARD_REQUIRED until the Explorer has the card. The door becomes CLOSED. Sends door:updated and facility:updated; the Explorer gets door:updated only if the door is visible to them.
- **camera:request** { cameraId }: Operator only. Answers with camera:feed to that socket, and again whenever something changes, until another camera is chosen or the Operator disconnects. `entities` are {id,type,x,y}; type EXPLORER, DOOR or an object type, only when in the camera's sight.
- **facility:updated:** `{ power, alarm, doors: [{id,x,y,electronic,state}], cameras: [{id,online}] }`. Power is true and alarm false until Chat 8.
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
