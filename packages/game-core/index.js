import testMapData from './maps/test-map.json' with { type: 'json' };
import { loadMap } from './map/validate.js';

export * from './map/tiles.js';
export * from './map/validate.js';
export * from './collision/index.js';
export * from './movement/index.js';
export * from './vision/index.js';
export * from './mission-rules/index.js';
export const testMap = loadMap(testMapData);
