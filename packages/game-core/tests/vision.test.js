import { describe, expect, it } from 'vitest';
import { getExplorerView, getVisionRadius, spawnPosition, testMap } from '../index.js';

const view = (extra = {}) => getExplorerView({ map: testMap, position: spawnPosition(testMap), radius: 5, ...extra });
const beyondDoor = (result) => [...result.visibleTiles, ...result.visibleObjects].filter(({ x }) => x > 6);

describe('vision', () => {
  it('uses the flashlight radius only when it has battery', () => {
    expect(getVisionRadius({ flashlightOn: true, battery: 40 })).toBe(5);
    expect(getVisionRadius({ flashlightOn: true, battery: 0 })).toBe(2);
    expect(getVisionRadius({ flashlightOn: false, battery: 40 })).toBe(2);
  });

  it('hides the room behind a closed door', () => {
    const result = view({ position: { x: 5.5, y: 4.5 } });
    expect(beyondDoor(result)).toEqual([]);
    expect(result.visibleTiles).toContainEqual({ x: 6, y: 4, type: 'DOOR_CLOSED' });
  });

  it('sees through an open door', () => {
    const result = view({ position: { x: 5.5, y: 4.5 }, doorStates: { 'door-manual': 'OPEN' } });
    expect(beyondDoor(result).length).toBeGreaterThan(0);
  });

  it('only lists objects that are visible and not collected', () => {
    const position = { x: 2.5, y: 2.5 };
    expect(view({ position }).visibleObjects.map((o) => o.id)).toContain('battery-1');
    expect(view({ position, collectedIds: ['battery-1'] }).visibleObjects.map((o) => o.id)).not.toContain('battery-1');
    expect(view({ position }).visibleObjects.map((o) => o.id)).not.toContain('generator');
  });

  it('never goes past the radius', () => {
    for (const tile of view({ radius: 2 }).visibleTiles) expect(Math.hypot(tile.x - 2, tile.y - 4)).toBeLessThanOrEqual(2);
  });
});
