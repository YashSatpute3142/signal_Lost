// Plays the real Forgotten Laboratory from spawn to extraction, tick by tick, without sockets.
// It proves the mission can be finished and gives the time a quick, careful run takes.
import { describe, expect, it } from 'vitest';
import { DoorState, ErrorCode, GAME, InteractionResult, MISSION, MatchOutcome, ObjectiveKey, ObjectiveStatus, SignalCondition } from '@signal-lost/shared';
import { MissionPhase, missionOutcome, scoreMission } from '@signal-lost/game-core';
import { advance } from '../src/game/engine/simulate.js';
import { FACILITIES } from '../src/game/maps/index.js';
import { missionFor } from '../src/game/missions/index.js';
import { createMatchState } from '../src/game/state/match-state.js';
import { unlock } from '../src/game/systems/doors.js';
import { interact } from '../src/game/systems/interactions.js';
import { TICK_MS, approveTerminal, tickMission } from '../src/game/systems/mission.js';

const map = FACILITIES['forgotten-laboratory'];
const config = missionFor(map.id);

function run() {
  const state = createMatchState(map);
  const log = [];
  let sequence = 0;
  let ticks = 0;
  const signals = new Set();

  const step = (direction) => {
    advance(map, state, direction ? { sequence: (sequence += 1), direction, sprint: false } : undefined);
    log.push(...tickMission(map, config, state));
    signals.add(state.signal);
    ticks += 1;
  };

  const hazards = map.objects.filter((o) => o.type === 'HAZARD');
  const walkable = (x, y) => map.tiles[y]?.[x] === '.' && !hazards.some((h) => h.x === x && h.y === y);
  // Shortest route over floor tiles, around the hazards. Doors are floor tiles; the walker opens them.
  function route(from, to) {
    const seen = new Map([[`${from.x},${from.y}`, null]]);
    const queue = [from];
    while (queue.length) {
      const cur = queue.shift();
      if (cur.x === to.x && cur.y === to.y) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = { x: cur.x + dx, y: cur.y + dy };
        const key = `${next.x},${next.y}`;
        if (walkable(next.x, next.y) && !seen.has(key)) { seen.set(key, cur); queue.push(next); }
      }
    }
    const path = [];
    for (let cur = to; cur; cur = seen.get(`${cur.x},${cur.y}`)) path.unshift(cur);
    return path;
  }

  function walkTo(target) {
    const path = route({ x: Math.floor(state.explorer.position.x), y: Math.floor(state.explorer.position.y) }, target);
    expect(path[0]).toBeDefined();
    expect(path.at(-1)).toEqual(target);
    for (const tile of path.slice(1)) {
      const door = map.doors.find((d) => d.x === tile.x && d.y === tile.y);
      if (door && state.doorStates[door.id] === DoorState.LOCKED) unlock(map, state, door.id); // the Operator, with the right card in the inventory
      if (door && state.doorStates[door.id] === DoorState.CLOSED) interact(map, state, door.id);
      if (door) expect(state.doorStates[door.id]).toBe(DoorState.OPEN);
      for (let guard = 0; guard < 40; guard += 1) {
        const dx = tile.x + 0.5 - state.explorer.position.x;
        const dy = tile.y + 0.5 - state.explorer.position.y;
        if (Math.abs(dx) <= 0.1 && Math.abs(dy) <= 0.1) break;
        step(Math.abs(dx) > 0.1 ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) });
      }
      expect(Math.hypot(tile.x + 0.5 - state.explorer.position.x, tile.y + 0.5 - state.explorer.position.y)).toBeLessThan(0.2);
    }
  }
  const use = (id) => {
    const outcome = interact(map, state, id);
    log.push(...outcome.events);
    return outcome.result;
  };
  const object = (id) => map.objects.find((o) => o.id === id);
  // Ask at a terminal, the Operator approves, hold E until the download is done.
  const download = (id) => {
    expect(use(id).result).toBe(InteractionResult.REQUESTED);
    log.push(...approveTerminal(state, id));
    expect(use(id).result).toBe(InteractionResult.STARTED);
    for (let i = 0; i < 80; i += 1) step();
  };
  return { state, log, step, walkTo, use, object, download, signals, ticks: () => ticks };
}

describe('the real facility can be completed', () => {
  it('card, unlock, power failure, generator, two logs, the second keycard, three samples, extraction, score', () => {
    const game = run();
    const { state } = game;
    const go = (id) => game.walkTo({ x: game.object(id).x, y: game.object(id).y });
    const take = (id) => {
      go(id);
      return game.use(id).result;
    };

    // The first card and the security door.
    expect(take('access-card')).toBe(InteractionResult.PICKED_UP);
    expect(() => unlock(map, state, 'door-extraction')).toThrow(expect.objectContaining({ code: ErrorCode.CARD_REQUIRED })); // the first card does not open it
    const door = map.doors.find((d) => d.id === 'door-security');
    game.walkTo({ x: door.x - 1, y: door.y });
    expect(state.facility.power).toBe(true);
    game.walkTo({ x: door.x + 2, y: door.y }); // through the door: the power fails
    expect(state.facility).toEqual({ power: false, alarm: true });
    expect(state.mission.phase).toBe(MissionPhase.POWER_FAILED);
    expect(state.mission.lockdownMs).toBeGreaterThan(MISSION.LOCKDOWN_MS - 30000); // a direct run is nowhere near the lockdown

    // The generator.
    go('generator');
    expect(game.use('generator').result).toBe(InteractionResult.STARTED);
    for (let i = 0; i < 100; i += 1) game.step();
    expect(state.facility.power).toBe(true);
    expect(state.mission.lockdownMs).toBeNull();
    expect(state.mission.objectives[ObjectiveKey.TERMINALS]).toBe(ObjectiveStatus.AVAILABLE);

    // Both logs, with the Operator's approval each time, and the second keycard in the Server room.
    go('terminal-2');
    game.download('terminal-2');
    expect(take('access-card-2')).toBe(InteractionResult.PICKED_UP);
    go('terminal-1');
    game.download('terminal-1');
    expect(state.mission.objectives[ObjectiveKey.TERMINALS]).toBe(ObjectiveStatus.COMPLETED);
    expect(state.mission.objectives[ObjectiveKey.EXTRACTION]).toBe(ObjectiveStatus.AVAILABLE);

    // The research samples: the lab, the storage room and the one next to a hazard.
    for (const id of ['research-data-1', 'research-data-2', 'research-data-3']) expect(take(id)).toBe(InteractionResult.COLLECTED);
    expect(state.mission.counts.RESEARCH_DATA).toEqual({ done: 3, total: 3 });
    expect(state.explorer.health).toBe(100); // the route stays away from the hazards

    // Out: the Operator unlocks the extraction bay with the second card, then extraction.
    expect(state.doorStates['door-extraction']).toBe(DoorState.LOCKED);
    expect(take('extraction')).toBe(InteractionResult.EXTRACTED);
    expect(state.doorStates['door-extraction']).toBe(DoorState.OPEN);
    expect(game.log).toContainEqual({ type: 'FINISH', reason: 'EXTRACTED' });

    const elapsedMs = game.ticks() * TICK_MS;
    const { done: samples, total } = state.mission.counts.RESEARCH_DATA;
    expect(missionOutcome({ escaped: true, samples, totalSamples: total })).toBe(MatchOutcome.SUCCESS);
    const { score } = scoreMission({
      generator: true, terminals: state.mission.counts.TERMINALS.done, samples, escaped: true,
      remainingMs: GAME.MATCH_DURATION_MS - elapsedMs, health: state.explorer.health,
    });
    expect(elapsedMs).toBeLessThan(8 * 60 * 1000); // a direct run takes a few minutes; the match allows 20
    expect(score).toBeGreaterThan(2800);
    expect(game.signals.has(SignalCondition.WEAK)).toBe(true);
    expect(state.signal).not.toBe(SignalCondition.WEAK);
  });
});
