import { describe, expect, it } from 'vitest';
import { createDoorStates, getExplorerView, spawnPosition, validateMap } from '@signal-lost/game-core';
import { FACILITIES } from './index.js';

const map = FACILITIES['forgotten-laboratory'];

describe('The Forgotten Laboratory', () => {
  it('passes the map checker', () => {
    expect(validateMap(map)).toEqual([]);
  });

  it('shows nothing from behind the security door at the start of it', () => {
    const doorStates = createDoorStates(map);
    const { visibleTiles } = getExplorerView({ map, doorStates, position: { x: 18.5, y: 11.5 }, radius: 5 });
    expect(visibleTiles.filter((tile) => tile.x > 19)).toEqual([]);
  });

  it('sends only a small part of the map from the spawn', () => {
    const view = getExplorerView({ map, position: spawnPosition(map), radius: 5 });
    expect(view.visibleTiles.length).toBeLessThan(60);
    expect(view.visibleObjects.map((o) => o.id)).not.toContain('access-card');
  });

  it('can only be crossed from west to east through the security door', () => {
    const sealed = structuredClone(map);
    sealed.doors = sealed.doors.filter((door) => door.id !== 'door-security');
    sealed.tiles[11] = `${sealed.tiles[11].slice(0, 19)}#${sealed.tiles[11].slice(20)}`;
    const errors = validateMap(sealed).join('\n');
    expect(errors).toContain('extraction cannot be reached');
    expect(errors).toContain('generator cannot be reached');
  });
});
