import { describe, expect, it } from 'vitest';
import { getExplorerView, getVisibleTiles, getVisionCone, getVisionRadius, spawnPosition, testMap } from '../index.js';

const view = (extra = {}) => getExplorerView({ map: testMap, position: spawnPosition(testMap), radius: 5, ...extra });
const beyondDoor = (result) => [...result.visibleTiles, ...result.visibleObjects].filter(({ x }) => x > 6);

describe('vision', () => {
  it('uses the flashlight radius only when it has battery', () => {
    expect(getVisionRadius({ flashlightOn: true, battery: 40 })).toBe(5);
    expect(getVisionRadius({ flashlightOn: true, battery: 0 })).toBe(1.5);
    expect(getVisionRadius({ flashlightOn: false, battery: 40 })).toBe(1.5);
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

  describe('flashlight beam', () => {
    const open = { tiles: Array.from({ length: 21 }, () => '.'.repeat(21)), doors: [], objects: [] };
    const at = { x: 10.5, y: 10.5 };
    const seen = (facing, radius = 5) => getVisibleTiles(open, {}, at, radius, getVisionCone({ flashlightOn: true, battery: 50, facing }));
    const has = (tiles, x, y) => tiles.some((t) => t.x === x && t.y === y);

    it('sees far ahead but not far behind or to the side', () => {
      const right = seen('right');
      expect(has(right, 15, 10)).toBe(true);
      expect(has(right, 5, 10)).toBe(false);
      expect(has(right, 10, 15)).toBe(false);
      expect(has(right, 10, 5)).toBe(false);
    });

    it('always sees the tiles right around the Explorer, even behind', () => {
      const right = seen('right');
      for (const [x, y] of [[9, 10], [9, 9], [9, 11], [10, 9], [10, 11]]) expect(has(right, x, y)).toBe(true);
      expect(has(right, 8, 10)).toBe(false);
    });

    it('follows the facing in all four directions', () => {
      expect(has(seen('left'), 5, 10)).toBe(true);
      expect(has(seen('up'), 10, 5)).toBe(true);
      expect(has(seen('down'), 10, 15)).toBe(true);
      expect(has(seen('down'), 10, 5)).toBe(false);
    });

    it('is much smaller than the old circle', () => {
      expect(seen('right').length).toBeLessThan(getVisibleTiles(open, {}, at, 5).length / 2);
    });

    it('has no beam when the light is off or the battery is empty', () => {
      expect(getVisionCone({ flashlightOn: false, battery: 50, facing: 'right' })).toBeNull();
      expect(getVisionCone({ flashlightOn: true, battery: 0, facing: 'right' })).toBeNull();
    });
  });
});
