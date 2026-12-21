export const GAME = Object.freeze({
  TICK_RATE: 20,
  TILE_SIZE: 32,
  RENDER_WIDTH: 640,
  RENDER_HEIGHT: 360,
  MATCH_DURATION_MS: 20 * 60 * 1000,
  RECONNECT_GRACE_MS: 60 * 1000,
});

export const EXPLORER = Object.freeze({
  MAX_HEALTH: 100,
  WALK_TILES_PER_SECOND: 4,
  SPRINT_TILES_PER_SECOND: 6,
  VISION_RADIUS_LIGHT: 5,
  VISION_RADIUS_DARK: 2,
  FLASHLIGHT_DURATION_MS: 10 * 60 * 1000,
  SPARE_BATTERY_COUNT: 2,
  SPARE_BATTERY_PERCENT: 50,
  HAZARD_DAMAGE: 25,
  HAZARD_IMMUNITY_MS: 2000,
  GENERATOR_HOLD_MS: 5000,
  TERMINAL_HOLD_MS: 4000,
});

export const RADIO = Object.freeze({
  MAX_LENGTH: 200,
  HISTORY: 50,
  DELAY_MS: Object.freeze({ NORMAL: 0, WEAK: 2000, CRITICAL: 5000 }),
});

export const SCORE = Object.freeze({
  GENERATOR: 500,
  ESCAPE: 500,
  PER_TERMINAL: 150, // for each terminal log downloaded
  PER_SAMPLE: 100, // for each research sample taken
  PER_SECOND_LEFT: 1,
  PER_HEALTH_POINT: 3,
});

export const RATE_LIMITS = Object.freeze({
  'player:input': { max: 30, windowMs: 1000 },
  'radio:send': { max: 5, windowMs: 10000 },
  'signal:send': { max: 5, windowMs: 10000 },
  'voice:signal': { max: 100, windowMs: 10000 },
  'room:join': { max: 10, windowMs: 60000 },
});

export const SIGNAL_ROLES = Object.freeze({
  EXPLORER: Object.freeze(['HELP', 'DANGER', 'NEED_POWER', 'OPEN_DOOR', 'FOUND_ITEM', 'EXTRACTION_READY']),
  OPERATOR: Object.freeze(['FOLLOW_ROUTE', 'STOP', 'DANGER']),
});

export const MISSION = Object.freeze({
  CRITICAL_SIGNAL_RANGE: 3, // tiles from a hazard where the radio signal turns Critical
  PROGRESS_STEP_MS: 250, // how often the hold progress is sent while E is held
  LOCKDOWN_MS: 4 * 60 * 1000, // after the power fails, the time to restart the generator before the facility locks down
});

// The objectives of The Forgotten Laboratory. Keys are part of the contract.
export const OBJECTIVES = Object.freeze([
  Object.freeze({ key: 'GENERATOR', title: 'Restart the generator', description: 'Hold E at the generator for 5 seconds to bring the power back.', optional: false }),
  Object.freeze({ key: 'TERMINALS', title: 'Download the facility logs', description: 'Ask for access at each terminal, wait for the Operator to approve, then hold E to download. Terminals work once the power is back.', optional: false }),
  Object.freeze({ key: 'RESEARCH_DATA', title: 'Recover the research samples', description: 'Take the research samples hidden around the facility.', optional: true }),
  Object.freeze({ key: 'EXTRACTION', title: 'Reach extraction', description: 'Find the extraction keycard, have the Operator unlock the bay, and leave.', optional: false }),
]);
