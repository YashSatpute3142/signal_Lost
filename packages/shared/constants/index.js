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
});

export const RADIO = Object.freeze({
  MAX_LENGTH: 200,
  HISTORY: 50,
  DELAY_MS: Object.freeze({ NORMAL: 0, WEAK: 2000, CRITICAL: 5000 }),
});

export const SCORE = Object.freeze({
  GENERATOR: 500,
  ESCAPE: 500,
  RESEARCH_DATA: 300,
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
