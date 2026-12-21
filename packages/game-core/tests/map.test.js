import { describe, expect, it } from 'vitest';
import { DEFAULT_CARD, cardFor, loadMap, testMap, validateMap } from '../index.js';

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

describe('map checker: cards, samples and terminals', () => {
  it('allows more cards, research samples and terminals than the minimum', () => {
    expect(broken((m) => {
      m.objects.push({ id: 'access-card-2', type: 'ACCESS_CARD', x: 14, y: 2 }); // behind the door the first card opens
      m.objects.push({ id: 'research-data-2', type: 'RESEARCH_DATA', x: 9, y: 7 });
      m.objects.push({ id: 'terminal-2', type: 'TERMINAL', x: 4, y: 6 });
    })).toBe('');
  });

  it('lets a door name the card that opens it', () => {
    expect(cardFor({ id: 'd' })).toBe(DEFAULT_CARD);
    expect(cardFor({ id: 'd', requires: 'access-card-2' })).toBe('access-card-2');
    expect(broken((m) => {
      m.objects.push({ id: 'access-card-2', type: 'ACCESS_CARD', x: 14, y: 2 });
      m.doors[1].requires = 'access-card'; // said out loud, same as the default
    })).toBe('');
  });

  it('rejects a locked door that needs a card that is not on the map', () => {
    expect(broken((m) => { m.doors[1].requires = 'access-card-9'; })).toContain('needs a card that is not on the map');
  });

  it('rejects a card that can only be reached through the door it opens', () => {
    const errors = broken((m) => {
      m.objects.push({ id: 'access-card-2', type: 'ACCESS_CARD', x: 14, y: 2 });
      m.doors[1].requires = 'access-card-2'; // the door needs the card, and the card is behind the door
    });
    expect(errors).toContain('behind a locked door');
    expect(errors).toContain('access-card-2');
  });

  it('still needs one card and one research sample', () => {
    expect(broken((m) => { m.objects = m.objects.filter((o) => o.type !== 'ACCESS_CARD'); })).toContain('Expected at least 1 of ACCESS_CARD');
    expect(broken((m) => { m.objects = m.objects.filter((o) => o.type !== 'RESEARCH_DATA'); })).toContain('Expected at least 1 of RESEARCH_DATA');
  });
});

