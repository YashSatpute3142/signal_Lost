import { createDoorStates, movePlayer, spawnPosition, testMap, tileAt } from '@signal-lost/game-core';
import { describe, expect, it } from 'vitest';
import { buildKnownMap } from '../src/game/known-map.js';
import { createPredictor } from '../src/game/prediction.js';

const flat = { tiles: ['#########', '#.......#', '#.......#', '#.......#', '#########'], doors: [] };
const move = (position, input) => movePlayer({ map: flat, doorStates: {}, position, ...input }).position;
const right = { direction: { x: 1, y: 0 }, sprint: false };
const start = { position: { x: 1.5, y: 2.5 }, sequence: 0 };

describe('prediction', () => {
  it('moves at once and numbers each input', () => {
    const p = createPredictor();
    p.reset(start);
    expect(p.push(right, move).sequence).toBe(1);
    expect(p.push(right, move).sequence).toBe(2);
    expect(p.position.x).toBeCloseTo(1.5 + 0.4, 5);
    expect(p.pending).toBe(2);
  });

  it('a confirming answer changes nothing and drops what the server used', () => {
    const p = createPredictor();
    p.reset(start);
    for (let i = 0; i < 4; i += 1) p.push(right, move);
    const error = p.reconcile({ position: { x: 1.5 + 0.2, y: 2.5 }, sequence: 1 }, move);
    expect(error).toBeLessThan(1e-9);
    expect(p.pending).toBe(3);
    expect(p.position.x).toBeCloseTo(1.5 + 0.8, 5);
  });

  it('a correction is replayed on top of the inputs the server has not seen yet', () => {
    const p = createPredictor();
    p.reset(start);
    for (let i = 0; i < 4; i += 1) p.push(right, move);
    // The server says input 2 ended at x = 1.6 (it was slowed down or blocked).
    const error = p.reconcile({ position: { x: 1.6, y: 2.5 }, sequence: 2 }, move);
    expect(error).toBeCloseTo(0.3, 5); // we were at 2.3, the server's answer replays to 2.0
    expect(p.position.x).toBeCloseTo(1.6 + 0.4, 5);
  });

  it('starts numbering after the last input the server used, so a refresh never repeats a number', () => {
    const p = createPredictor();
    p.reset({ position: { x: 3.5, y: 2.5 }, sequence: 41 });
    expect(p.push(right, move).sequence).toBe(42);
  });

  it('stays in step with the server over a long walk into a wall', () => {
    const p = createPredictor();
    p.reset(start);
    let server = { ...start.position };
    for (let i = 1; i <= 80; i += 1) {
      p.push(right, move);
      server = move(server, right);
      if (i % 3 === 0) expect(p.reconcile({ position: server, sequence: i }, move)).toBeLessThan(1e-9);
    }
    expect(p.position.x).toBeCloseTo(7.7, 5);
  });
});

describe('known map', () => {
  it('lets game-core move through what the server showed, and treats everything else as wall', () => {
    const tiles = [];
    for (let y = 9; y <= 13; y += 1) for (let x = 1; x <= 5; x += 1) tiles.push({ x, y, type: y === 9 || y === 13 || x === 1 ? 'WALL' : 'FLOOR' });
    const { map, doorStates } = buildKnownMap(tiles, []);
    let position = { x: 3.5, y: 11.5 };
    for (let i = 0; i < 40; i += 1) position = movePlayer({ map, doorStates, position, direction: { x: 1, y: 0 }, sprint: true }).position;
    expect(position.x).toBeCloseTo(5.7, 5); // stops at the edge of what it knows (tile 6 was never sent)
    for (let i = 0; i < 40; i += 1) position = movePlayer({ map, doorStates, position, direction: { x: 0, y: -1 }, sprint: true }).position;
    expect(position.y).toBeCloseTo(10.3, 5);
  });

  it('keeps door states, so a closed door blocks and an open one does not', () => {
    const build = (type) => buildKnownMap(
      [{ x: 1, y: 1, type: 'FLOOR' }, { x: 2, y: 1, type: type }, { x: 3, y: 1, type: 'FLOOR' }, ...[1, 2, 3].flatMap((x) => [{ x, y: 0, type: 'WALL' }, { x, y: 2, type: 'WALL' }])],
      [{ id: 'd1', type: 'DOOR', x: 2, y: 1 }],
    );
    const walk = ({ map, doorStates }) => {
      let position = { x: 1.5, y: 1.5 };
      for (let i = 0; i < 20; i += 1) position = movePlayer({ map, doorStates, position, direction: { x: 1, y: 0 }, sprint: false }).position;
      return position.x;
    };
    expect(walk(build('DOOR_CLOSED'))).toBeCloseTo(1.7, 5);
    expect(walk(build('DOOR_OPEN'))).toBeGreaterThan(2.5);
    expect(build('DOOR_LOCKED').doorStates).toEqual({ d1: 'LOCKED' });
  });

  it('agrees with the real map near the spawn point', () => {
    // What the server would show around the spawn, rebuilt as a known map, must give the same step as the real map.
    const doorStates = createDoorStates(testMap);
    const position = spawnPosition(testMap);
    const [cx, cy] = [Math.floor(position.x), Math.floor(position.y)];
    const tiles = [];
    for (let y = Math.max(0, cy - 4); y <= Math.min(testMap.tiles.length - 1, cy + 4); y += 1) {
      for (let x = Math.max(0, cx - 4); x <= Math.min(testMap.tiles[0].length - 1, cx + 4); x += 1) {
        tiles.push({ x, y, type: tileAt(testMap, x, y) });
      }
    }
    const known = buildKnownMap(tiles, []);
    for (const direction of [{ x: 1, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 1 }]) {
      const input = { direction, sprint: true };
      expect(movePlayer({ ...known, position, ...input }).position).toEqual(movePlayer({ map: testMap, doorStates, position, ...input }).position);
    }
  });
});
