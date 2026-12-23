const toEnum = (...values) => Object.freeze(Object.fromEntries(values.map((value) => [value, value])));

export const PlayerRole = toEnum('EXPLORER', 'OPERATOR');
export const Difficulty = toEnum('EASY', 'HARD', 'DEATH');
export const Facing = toEnum('up', 'down', 'left', 'right');
export const RoomStatus = toEnum('WAITING_FOR_PLAYERS', 'FULL', 'READY', 'STARTED', 'COMPLETED', 'CLOSED');
export const MatchStatus = toEnum('RUNNING', 'PAUSED', 'COMPLETED', 'FAILED', 'ABANDONED');
export const MatchOutcome = toEnum('SUCCESS', 'PARTIAL_SUCCESS', 'FAILURE', 'ABANDONED');
export const ObjectiveStatus = toEnum('LOCKED', 'AVAILABLE', 'IN_PROGRESS', 'COMPLETED', 'FAILED');
export const RadioStatus = toEnum('SENT', 'DELIVERED');
export const ObjectiveKey = toEnum('GENERATOR', 'TERMINALS', 'RESEARCH_DATA', 'EXTRACTION');
export const ScoreKey = toEnum('GENERATOR', 'TERMINALS', 'RESEARCH_DATA', 'ESCAPE', 'TIME_BONUS', 'HEALTH_BONUS', 'DIFFICULTY_BONUS');
export const EndReason = toEnum('EXTRACTED', 'TIME_UP', 'EXPLORER_DOWN', 'LOCKDOWN', 'ABANDONED');
export const InteractionResult = toEnum('OPEN', 'CLOSED', 'LOCKED', 'PICKED_UP', 'STARTED', 'CANCELLED', 'RESTORED', 'COLLECTED', 'EXTRACTED', 'REQUESTED', 'APPROVED');
export const MatchEventType = toEnum(
  'MATCH_STARTED', 'PLAYER_DISCONNECTED', 'PLAYER_RECONNECTED', 'MATCH_ABANDONED', 'ITEM_COLLECTED', 'DOOR_UNLOCKED',
  'POWER_FAILED', 'POWER_RESTORED', 'TERMINAL_APPROVED', 'TERMINAL_DOWNLOADED', 'MISSION_ENDED'
);
export const DoorState = toEnum('LOCKED', 'CLOSED', 'OPEN');
export const SignalCondition = toEnum('NORMAL', 'WEAK', 'CRITICAL');
export const SignalType = toEnum('HELP', 'DANGER', 'NEED_POWER', 'OPEN_DOOR', 'FOUND_ITEM', 'FOLLOW_ROUTE', 'STOP', 'EXTRACTION_READY');
export const ErrorCode = toEnum(
  'UNAUTHENTICATED', 'FORBIDDEN_ROLE', 'INVALID_PAYLOAD', 'RATE_LIMITED', 'ROOM_NOT_FOUND', 'ROOM_FULL',
  'ROLE_TAKEN', 'NOT_READY', 'MATCH_NOT_RUNNING', 'OUT_OF_RANGE', 'DOOR_POWER_REQUIRED', 'CARD_REQUIRED'
);
