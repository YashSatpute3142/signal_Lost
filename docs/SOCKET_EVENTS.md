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
`{ sequence, tick, position, health, battery, flashlight, inventory, signal, visibleTiles: [{x,y,type}], visibleObjects: [{id,type,x,y}] }`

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
- game:start is not built yet (Chat 5).
