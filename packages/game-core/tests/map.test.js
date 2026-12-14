import { describe, expect, it } from 'vitest';
import { loadMap, testMap, validateMap } from '../index.js';

const broken = (change) => {
  const copy = structuredClone(testMap);
  change(copy);
  return validateMap(copy).join('\n');
};

describe('map checker', () => {
  it('accepts the test map', () => {
    expect(validateMap(testMap)).toEqual([]);
  });

  it.each([
    ['a gap in the edge', (m) => { m.tiles[0] = `.${m.tiles[0].slice(1)}`; }, 'edge must be wall'],
    ['uneven rows', (m) => { m.tiles[2] += '#'; }, 'different length'],
    ['an unknown tile', (m) => { m.tiles[1] = `#?${m.tiles[1].slice(2)}`; }, 'unknown tile'],
    ['a repeated id', (m) => { m.objects[1].id = m.objects[0].id; }, 'Duplicate id'],
    ['an object in a wall', (m) => { m.objects[0].x = 0; }, 'not on floor'],
    ['a door in open floor', (m) => { m.doors[0].x = 3; }, 'not in a doorway'],
    ['a missing generator', (m) => { m.objects = m.objects.filter((o) => o.type !== 'GENERATOR'); }, 'GENERATOR'],
    ['a card behind the locked door', (m) => { m.objects[0].x = 14; }, 'behind a locked door'],
    ['a sealed room', (m) => { m.doors = []; m.tiles[4] = '#.....#.....#....#'; }, 'cannot be reached'],
    ['a broken list entry', (m) => { m.doors.push(null); }, 'must contain objects'],
  ])('rejects %s', (_name, change, message) => {
    expect(broken(change)).toContain(message);
  });

  it('throws when loading an invalid map', () => {
    expect(() => loadMap({})).toThrow('Invalid map');
    expect(validateMap(null)).toHaveLength(1);
  });
});
