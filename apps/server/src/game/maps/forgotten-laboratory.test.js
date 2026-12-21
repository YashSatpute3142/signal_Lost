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

  it('has the pieces of the mission spread over the facility', () => {
    const roomOf = (o) => map.rooms.find((r) => o.x >= r.x && o.x < r.x + r.w && o.y >= r.y && o.y < r.y + r.h).id;
    const of = (type) => map.objects.filter((o) => o.type === type);
    expect(of('RESEARCH_DATA')).toHaveLength(3);
    expect(new Set(of('RESEARCH_DATA').map(roomOf)).size).toBe(3); // three different rooms
    expect(of('TERMINAL')).toHaveLength(2);
    expect(new Set(of('TERMINAL').map(roomOf)).size).toBe(2);
    expect(of('ACCESS_CARD').map((o) => o.id)).toEqual(['access-card', 'access-card-2']);
    const security = map.doors.find((d) => d.id === 'door-security');
    const extraction = map.doors.find((d) => d.id === 'door-extraction');
    expect([security.state, security.electronic, security.requires]).toEqual(['LOCKED', true, 'access-card']);
    expect([extraction.state, extraction.electronic, extraction.requires]).toEqual(['LOCKED', true, 'access-card-2']);
    // The extraction keycard is in the east half, the first card is in the west half.
    expect(of('ACCESS_CARD').find((o) => o.id === 'access-card').x).toBeLessThan(security.x);
    expect(of('ACCESS_CARD').find((o) => o.id === 'access-card-2').x).toBeGreaterThan(security.x);
    expect(map.version).toBe(2);
  });
});

