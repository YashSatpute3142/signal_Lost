// The mission rules without sockets or timers: every tick is one call, so a 5 second hold takes a few milliseconds.
import { describe, expect, it } from 'vitest';
import { EXPLORER, ErrorCode, InteractionResult, MISSION, ObjectiveKey, ObjectiveStatus, SignalCondition } from '@signal-lost/shared';
import { MissionPhase, loadMap, objectiveList } from '@signal-lost/game-core';
import { missionFor } from '../src/game/missions/index.js';
import { advance } from '../src/game/engine/simulate.js';
import { createMatchState } from '../src/game/state/match-state.js';
import { requestUnlock, unlock } from '../src/game/systems/doors.js';
import { interact } from '../src/game/systems/interactions.js';
import { TICK_MS, approveTerminal, cancelHold, tickMission } from '../src/game/systems/mission.js';

const map = loadMap({
  id: 'forgotten-laboratory', name: 'Engine test lab', version: 1,
  tiles: ['################', '#...#..........#', '#..............#', '#...#..........#', '################'],
  spawn: { x: 1, y: 2 },
  rooms: [{ id: 'west', name: 'West room', x: 1, y: 1, w: 3, h: 3 }, { id: 'east', name: 'East room', x: 5, y: 1, w: 10, h: 3 }],
  doors: [{ id: 'door-security', x: 4, y: 2, state: 'LOCKED', electronic: true }],
  objects: [
    { id: 'access-card', type: 'ACCESS_CARD', x: 1, y: 1 }, { id: 'battery-1', type: 'BATTERY', x: 2, y: 3 }, { id: 'battery-2', type: 'BATTERY', x: 12, y: 1 },
    { id: 'research-data-1', type: 'RESEARCH_DATA', x: 6, y: 1 }, { id: 'research-data-2', type: 'RESEARCH_DATA', x: 7, y: 1 }, { id: 'research-data-3', type: 'RESEARCH_DATA', x: 7, y: 3 },
    { id: 'generator', type: 'GENERATOR', x: 8, y: 1 }, { id: 'terminal-1', type: 'TERMINAL', x: 8, y: 3 }, { id: 'terminal-2', type: 'TERMINAL', x: 9, y: 3 },
    { id: 'access-card-2', type: 'ACCESS_CARD', x: 11, y: 1 },
    { id: 'hazard-1', type: 'HAZARD', x: 13, y: 3 }, { id: 'extraction', type: 'EXTRACTION', x: 14, y: 1 },
  ],
  cameras: [{ id: 'cam-01', name: 'East room', x: 10, y: 3, radius: 5 }],
});
const config = missionFor('forgotten-laboratory');

const fresh = () => createMatchState(map);
const at = (state, x, y) => { state.explorer.position = { x, y }; };
const tick = (state, times = 1) => {
  const events = [];
  for (let i = 0; i < times; i += 1) {
    advance(map, state, undefined);
    events.push(...tickMission(map, config, state));
  }
  return events;
};
const types = (events) => events.map((e) => e.type);
const status = (state, key) => state.mission.objectives[key];

// A state where the power has already failed.
function dark() {
  const state = fresh();
  at(state, 5.5, 1.5);
  tick(state);
  return state;
}
// A state where the generator has been restarted.
function restored() {
  const state = dark();
  at(state, 8.5, 1.5);
  interact(map, state, 'generator');
  tick(state, 100);
  return state;
}
// Asks at a terminal, the Operator approves, the Explorer holds E until it is downloaded.
function download(state, id, x = 8.5) {
  at(state, x, 2.5);
  interact(map, state, id);
  approveTerminal(state, id);
  interact(map, state, id);
  tick(state, 80);
}
// Generator running and both logs downloaded: extraction is open.
function ready() {
  const state = restored();
  download(state, 'terminal-1', 8.5);
  download(state, 'terminal-2', 9.5);
  return state;
}

describe('power failure', () => {
  it('starts only when the middle of the Explorer is past the security door', () => {
    const state = fresh();
    at(state, 3.5, 2.5);
    expect(tick(state)).toEqual([]);
    at(state, 4.9, 2.5); // standing in the doorway
    expect(types(tick(state))).not.toContain('POWER');
    expect(state.facility).toEqual({ power: true, alarm: false });
    at(state, 5.1, 2.5);
    const events = tick(state);
    expect(events).toContainEqual({ type: 'POWER', power: false });
    expect(events).toContainEqual({ type: 'OBJECTIVE', key: ObjectiveKey.GENERATOR, status: ObjectiveStatus.AVAILABLE });
    expect(state.facility).toEqual({ power: false, alarm: true });
    expect(state.mission.phase).toBe(MissionPhase.POWER_FAILED);
    expect(state.signal).toBe(SignalCondition.WEAK);
  });

  it('happens once, even if the Explorer walks back and forth', () => {
    const state = dark();
    at(state, 3.5, 2.5);
    tick(state);
    at(state, 6.5, 2.5);
    expect(types(tick(state))).not.toContain('POWER');
    expect(state.mission.phase).toBe(MissionPhase.POWER_FAILED);
  });

  it('refuses to unlock a door without power', () => {
    const state = dark();
    state.explorer.inventory.push('access-card');
    expect(() => unlock(map, state, 'door-security')).toThrow(expect.objectContaining({ code: ErrorCode.DOOR_POWER_REQUIRED }));
  });
});

describe('generator', () => {
  it('cannot be restarted while the power is on, and extraction stays locked', () => {
    const state = fresh();
    at(state, 8.5, 1.5);
    expect(interact(map, state, 'generator').result).toEqual({ objectId: 'generator', result: InteractionResult.LOCKED });
    expect(state.mission.hold).toBeNull();
    at(state, 14.5, 1.5);
    expect(interact(map, state, 'extraction').result.result).toBe(InteractionResult.LOCKED);
    expect(state.mission.phase).toBe(MissionPhase.RUNNING);
  });

  it('needs the full 5 seconds held, reports progress, then restores everything', () => {
    const state = dark();
    at(state, 8.5, 1.5);
    const started = interact(map, state, 'generator');
    expect(started.result).toEqual({ objectId: 'generator', result: InteractionResult.STARTED, progress: 0 });
    expect(status(state, ObjectiveKey.GENERATOR)).toBe(ObjectiveStatus.IN_PROGRESS);

    const early = tick(state, 99); // 4.95 seconds
    expect(types(early)).not.toContain('RESTORED');
    expect(state.facility.power).toBe(false);
    const progress = early.filter((e) => e.type === 'HOLD').map((e) => e.progress);
    expect(progress).toHaveLength(19); // one every 250 ms
    expect(progress[0]).toBeCloseTo(0.05);
    expect(progress.at(-1)).toBeCloseTo(0.95);

    const last = tick(state);
    expect(types(last)).toEqual(expect.arrayContaining(['RESTORED', 'POWER', 'OBJECTIVE']));
    expect(state.facility).toEqual({ power: true, alarm: false });
    expect(state.mission.phase).toBe(MissionPhase.POWER_RESTORED);
    expect(state.mission.hold).toBeNull();
    expect(status(state, ObjectiveKey.GENERATOR)).toBe(ObjectiveStatus.COMPLETED);
    expect(status(state, ObjectiveKey.TERMINALS)).toBe(ObjectiveStatus.AVAILABLE); // the terminals boot with the network
    expect(status(state, ObjectiveKey.EXTRACTION)).toBe(ObjectiveStatus.LOCKED); // still needs the logs
    expect(state.signal).toBe(SignalCondition.NORMAL);
    expect(TICK_MS * 100).toBe(EXPLORER.GENERATOR_HOLD_MS);
  });

  it('is cancelled by letting go, and starts again from zero', () => {
    const state = dark();
    at(state, 8.5, 1.5);
    interact(map, state, 'generator');
    tick(state, 60);
    const events = [];
    cancelHold(state, events);
    expect(events).toEqual([{ type: 'HOLD_CANCELLED', objectId: 'generator' }, { type: 'OBJECTIVE', key: ObjectiveKey.GENERATOR, status: ObjectiveStatus.AVAILABLE }]);
    cancelHold(state, events); // nothing left to cancel
    expect(events).toHaveLength(2);
    expect(interact(map, state, 'generator').result.progress).toBe(0);
  });

  it('is cancelled by walking away', () => {
    const state = dark();
    at(state, 8.5, 1.5);
    interact(map, state, 'generator');
    tick(state, 20);
    at(state, 10.5, 1.5); // 2 tiles away, out of reach
    const events = tick(state);
    expect(types(events)).toContain('HOLD_CANCELLED');
    expect(state.mission.hold).toBeNull();
    expect(status(state, ObjectiveKey.GENERATOR)).toBe(ObjectiveStatus.AVAILABLE);
    tick(state, 200);
    expect(state.facility.power).toBe(false); // it never completes on its own
  });

  it('pressing E again while already holding does not reset the progress', () => {
    const state = dark();
    at(state, 8.5, 1.5);
    interact(map, state, 'generator');
    tick(state, 40);
    expect(interact(map, state, 'generator').result.progress).toBeCloseTo(0.4);
  });

  it('cannot be restarted twice', () => {
    const state = restored();
    expect(() => interact(map, state, 'generator')).toThrow(expect.objectContaining({ code: ErrorCode.INVALID_PAYLOAD }));
    expect(state.mission.hold).toBeNull();
  });

  it('is released when the Explorer starts something else', () => {
    const state = dark();
    at(state, 7.5, 1.5);
    interact(map, state, 'generator');
    const { events } = interact(map, state, 'research-data-1');
    expect(types(events)).toContain('HOLD_CANCELLED');
    expect(state.mission.hold).toBeNull();
  });
});

describe('items', () => {
  it('collects each research sample once and only once, and counts them', () => {
    const state = fresh();
    at(state, 6.5, 2.5);
    const first = interact(map, state, 'research-data-1');
    expect(first.result).toEqual({ objectId: 'research-data-1', result: InteractionResult.COLLECTED });
    expect(first.events).toContainEqual({ type: 'OBJECTIVE', key: ObjectiveKey.RESEARCH_DATA, status: ObjectiveStatus.IN_PROGRESS, done: 1, total: 3 });
    expect(() => interact(map, state, 'research-data-1')).toThrow(expect.objectContaining({ code: ErrorCode.OUT_OF_RANGE }));
    expect(state.mission.counts.RESEARCH_DATA.done).toBe(1);
    const second = interact(map, state, 'research-data-2');
    expect(second.events).toContainEqual({ type: 'OBJECTIVE', key: ObjectiveKey.RESEARCH_DATA, status: ObjectiveStatus.IN_PROGRESS, done: 2, total: 3 });
    at(state, 7.5, 2.5);
    const third = interact(map, state, 'research-data-3');
    expect(third.events).toContainEqual({ type: 'OBJECTIVE', key: ObjectiveKey.RESEARCH_DATA, status: ObjectiveStatus.COMPLETED, done: 3, total: 3 });
    expect(state.explorer.inventory).toEqual(['research-data-1', 'research-data-2', 'research-data-3']);
  });

  it('uses a spare battery at once: +50%, never above 100%, and only once', () => {
    const state = fresh();
    state.explorer.battery = 30;
    at(state, 2.5, 2.5);
    const taken = interact(map, state, 'battery-1');
    expect(taken.result.result).toBe(InteractionResult.PICKED_UP);
    expect(state.explorer.battery).toBe(80);
    expect(state.explorer.inventory).toEqual([]); // used, not carried
    expect(() => interact(map, state, 'battery-1')).toThrow(expect.objectContaining({ code: ErrorCode.OUT_OF_RANGE }));
    expect(state.explorer.battery).toBe(80);

    const full = fresh();
    full.explorer.battery = 90;
    at(full, 2.5, 2.5);
    interact(map, full, 'battery-1');
    expect(full.explorer.battery).toBe(100);
  });

  it('keeps only cards and research samples in the inventory', () => {
    const state = fresh();
    at(state, 1.5, 1.5);
    interact(map, state, 'access-card');
    at(state, 6.5, 1.5);
    interact(map, state, 'research-data-1');
    expect(state.explorer.inventory).toEqual(['access-card', 'research-data-1']);
  });

  it('does not let the Explorer use a hazard', () => {
    const state = fresh();
    at(state, 12.5, 2.5);
    expect(() => interact(map, state, 'hazard-1')).toThrow(expect.objectContaining({ code: ErrorCode.INVALID_PAYLOAD }));
  });
});

describe('extraction', () => {
  it('stays locked until the generator runs and every log is downloaded, then ends the mission once', () => {
    const early = restored();
    at(early, 14.5, 1.5);
    expect(interact(map, early, 'extraction').result.result).toBe(InteractionResult.LOCKED); // generator alone is not enough
    download(early, 'terminal-1', 8.5);
    at(early, 14.5, 1.5);
    expect(interact(map, early, 'extraction').result.result).toBe(InteractionResult.LOCKED); // one log of two

    const state = ready();
    expect(status(state, ObjectiveKey.EXTRACTION)).toBe(ObjectiveStatus.AVAILABLE);
    at(state, 14.5, 1.5);
    const { result, events } = interact(map, state, 'extraction');
    expect(result.result).toBe(InteractionResult.EXTRACTED);
    expect(events).toContainEqual({ type: 'FINISH', reason: 'EXTRACTED' });
    expect(state.mission.phase).toBe(MissionPhase.EXTRACTED);
    expect(status(state, ObjectiveKey.EXTRACTION)).toBe(ObjectiveStatus.COMPLETED);
    const again = interact(map, state, 'extraction');
    expect(again.result.result).toBe(InteractionResult.LOCKED); // no second ending, no second reward
    expect(types(again.events)).not.toContain('FINISH');
  });
});

describe('terminals', () => {
  it('are offline until the power is back', () => {
    const state = fresh();
    at(state, 8.5, 2.5);
    expect(interact(map, state, 'terminal-1').result.result).toBe(InteractionResult.LOCKED);
    const dark_ = dark();
    at(dark_, 8.5, 2.5);
    expect(interact(map, dark_, 'terminal-1').result.result).toBe(InteractionResult.LOCKED);
    expect(dark_.terminals['terminal-1']).toBe('IDLE');
  });

  it('ask first: the request goes to the Operator, and asking again does not repeat it', () => {
    const state = restored();
    at(state, 8.5, 2.5);
    const asked = interact(map, state, 'terminal-1');
    expect(asked.result).toEqual({ objectId: 'terminal-1', result: InteractionResult.REQUESTED });
    expect(asked.events).toContainEqual({ type: 'TERMINAL_REQUEST', objectId: 'terminal-1', name: 'East room terminal' });
    expect(state.mission.hold).toBeNull(); // no download before the Operator says yes
    const again = interact(map, state, 'terminal-1');
    expect(again.result.result).toBe(InteractionResult.REQUESTED);
    expect(types(again.events)).not.toContain('TERMINAL_REQUEST');
  });

  it('can only be approved when there is a request, and only once', () => {
    const state = restored();
    expect(() => approveTerminal(state, 'terminal-1')).toThrow(expect.objectContaining({ code: ErrorCode.INVALID_PAYLOAD })); // nothing asked yet
    expect(() => approveTerminal(state, 'nope')).toThrow(expect.objectContaining({ code: ErrorCode.INVALID_PAYLOAD }));
    at(state, 8.5, 2.5);
    interact(map, state, 'terminal-1');
    expect(approveTerminal(state, 'terminal-1')).toEqual([{ type: 'TERMINAL_APPROVED', objectId: 'terminal-1' }]);
    expect(() => approveTerminal(state, 'terminal-1')).toThrow(expect.objectContaining({ code: ErrorCode.INVALID_PAYLOAD }));
  });

  it('need a 4 second hold after approval, with progress, and can be cancelled without asking again', () => {
    const state = restored();
    at(state, 8.5, 2.5);
    interact(map, state, 'terminal-1');
    approveTerminal(state, 'terminal-1');
    const started = interact(map, state, 'terminal-1');
    expect(started.result).toEqual({ objectId: 'terminal-1', result: InteractionResult.STARTED, progress: 0 });
    const early = tick(state, 79);
    expect(types(early)).not.toContain('COLLECTED');
    expect(early.filter((e) => e.type === 'HOLD')).toHaveLength(15);
    const events = [];
    cancelHold(state, events);
    expect(events).toEqual([{ type: 'HOLD_CANCELLED', objectId: 'terminal-1' }]); // the terminal stays approved
    expect(state.terminals['terminal-1']).toBe('APPROVED');
    expect(interact(map, state, 'terminal-1').result.progress).toBe(0);
    const last = tick(state, 80);
    expect(last).toContainEqual({ type: 'COLLECTED', objectId: 'terminal-1' });
    expect(last).toContainEqual({ type: 'OBJECTIVE', key: ObjectiveKey.TERMINALS, status: ObjectiveStatus.IN_PROGRESS, done: 1, total: 2 });
    expect(state.terminals['terminal-1']).toBe('DOWNLOADED');
  });

  it('are cancelled by walking away, and a downloaded terminal cannot be used again', () => {
    const state = restored();
    at(state, 8.5, 2.5);
    interact(map, state, 'terminal-1');
    approveTerminal(state, 'terminal-1');
    interact(map, state, 'terminal-1');
    tick(state, 10);
    at(state, 12.5, 2.5);
    expect(types(tick(state))).toContain('HOLD_CANCELLED');
    at(state, 8.5, 2.5);
    interact(map, state, 'terminal-1'); // still approved: back to holding, no new request
    tick(state, 80);
    expect(state.mission.counts.TERMINALS.done).toBe(1);
    at(state, 8.5, 2.5);
    expect(() => interact(map, state, 'terminal-1')).toThrow(expect.objectContaining({ code: ErrorCode.INVALID_PAYLOAD }));
    expect(state.mission.counts.TERMINALS.done).toBe(1); // no second reward
  });

  it('complete their objective after both logs and open extraction', () => {
    const state = restored();
    download(state, 'terminal-1', 8.5);
    expect(status(state, ObjectiveKey.TERMINALS)).toBe(ObjectiveStatus.IN_PROGRESS);
    expect(status(state, ObjectiveKey.EXTRACTION)).toBe(ObjectiveStatus.LOCKED);
    download(state, 'terminal-2', 9.5);
    expect(status(state, ObjectiveKey.TERMINALS)).toBe(ObjectiveStatus.COMPLETED);
    expect(status(state, ObjectiveKey.EXTRACTION)).toBe(ObjectiveStatus.AVAILABLE);
    expect(objectiveList(state.mission)).toContainEqual({ key: 'TERMINALS', status: 'COMPLETED', done: 2, total: 2 });
  });

  it('a facility with no terminals has nothing to download', () => {
    const bare = structuredClone(map);
    bare.objects = bare.objects.filter((o) => o.type !== 'TERMINAL');
    const state = createMatchState(bare);
    state.explorer.position = { x: 5.5, y: 1.5 };
    const run = (n) => { for (let i = 0; i < n; i += 1) { advance(bare, state, undefined); tickMission(bare, config, state); } };
    run(1);
    state.explorer.position = { x: 8.5, y: 1.5 };
    interact(bare, state, 'generator');
    run(100);
    expect(status(state, ObjectiveKey.TERMINALS)).toBe(ObjectiveStatus.COMPLETED);
    expect(status(state, ObjectiveKey.EXTRACTION)).toBe(ObjectiveStatus.AVAILABLE);
  });
});

describe('lockdown', () => {
  it('starts with the power failure and not before', () => {
    const state = fresh();
    expect(state.mission.lockdownMs).toBeNull();
    tick(state, 20);
    expect(state.mission.lockdownMs).toBeNull();
    at(state, 5.5, 1.5);
    tick(state);
    expect(state.mission.lockdownMs).toBe(MISSION.LOCKDOWN_MS - TICK_MS);
  });

  it('counts down only while the match ticks, and ends the mission at zero', () => {
    const state = dark();
    at(state, 8.5, 1.5);
    const events = tick(state, MISSION.LOCKDOWN_MS / TICK_MS - 2); // all but the last ticks
    expect(types(events)).not.toContain('FINISH');
    const last = tick(state, 2);
    expect(last).toContainEqual({ type: 'FINISH', reason: 'LOCKDOWN' });
    expect(state.mission.lockdownMs).toBe(0);
  });

  it('is cancelled when the generator runs', () => {
    const state = dark();
    at(state, 8.5, 1.5);
    interact(map, state, 'generator');
    tick(state, 100);
    expect(state.mission.lockdownMs).toBeNull();
    expect(types(tick(state, MISSION.LOCKDOWN_MS / TICK_MS + 10))).not.toContain('FINISH');
  });

  it('drops a hold when it runs out', () => {
    const state = dark();
    state.mission.lockdownMs = TICK_MS * 3;
    at(state, 8.5, 1.5);
    interact(map, state, 'generator');
    const events = tick(state, 3);
    expect(types(events)).toEqual(expect.arrayContaining(['HOLD_CANCELLED', 'FINISH']));
  });
});

describe('the second keycard', () => {
  it('opens a door that names it, and not the first card', () => {
    const custom = structuredClone(map);
    custom.doors[0].requires = 'access-card-2';
    const state = createMatchState(custom);
    state.explorer.inventory.push('access-card');
    expect(() => unlock(custom, state, 'door-security')).toThrow(expect.objectContaining({ code: ErrorCode.CARD_REQUIRED, message: 'The Explorer does not have the extraction keycard yet.' }));
    state.explorer.inventory.push('access-card-2');
    expect(unlock(custom, state, 'door-security')).toBe(true);
  });

  it('is picked up like any card', () => {
    const state = fresh();
    at(state, 11.5, 2.5);
    expect(interact(map, state, 'access-card-2').result.result).toBe(InteractionResult.PICKED_UP);
    expect(state.explorer.inventory).toEqual(['access-card-2']);
  });
});

describe('hazards', () => {
  it('hurts for 25, then protects for 2 seconds, then hurts again', () => {
    const state = fresh();
    at(state, 13.5, 3.5);
    expect(tick(state)).toContainEqual({ type: 'DAMAGE' });
    expect(state.explorer.health).toBe(75);
    tick(state, 39); // 1.95 seconds later
    expect(state.explorer.health).toBe(75);
    tick(state);
    expect(state.explorer.health).toBe(50);
  });

  it('does nothing beside the hazard and does not block movement', () => {
    const state = fresh();
    at(state, 12.5, 3.5);
    tick(state, 10);
    expect(state.explorer.health).toBe(100);
    state.explorer.position = { x: 12.6, y: 3.5 };
    for (let i = 0; i < 12; i += 1) advance(map, state, { sequence: i + 1, direction: { x: 1, y: 0 }, sprint: false });
    expect(state.explorer.position.x).toBeGreaterThan(13.5); // walked straight across the hazard tile
  });

  it('ends the mission when health reaches zero, and then nothing ticks', () => {
    const state = fresh();
    at(state, 13.5, 3.5);
    const all = tick(state, 121); // hits at 0, 2, 4 and 6 seconds
    expect(state.explorer.health).toBe(0);
    expect(state.explorer.alive).toBe(false);
    expect(all).toContainEqual({ type: 'FINISH', reason: 'EXPLORER_DOWN' });
    expect(tick(state, 5)).toEqual([]);
  });

  it('drops a hold when the Explorer goes down', () => {
    const state = dark();
    at(state, 8.5, 1.5);
    interact(map, state, 'generator');
    state.explorer.alive = false;
    expect(types(tick(state))).toContain('HOLD_CANCELLED');
  });
});

describe('flashlight battery', () => {
  it('drains over 10 minutes and then switches itself off', () => {
    const state = fresh();
    state.explorer.flashlight = true;
    tick(state, 6000); // 5 minutes
    expect(state.explorer.battery).toBeCloseTo(50, 1);
    const rest = tick(state, 6000);
    expect(state.explorer.battery).toBe(0);
    expect(state.explorer.flashlight).toBe(false);
    expect(types(rest)).toContain('BATTERY');
  });

  it('only reports whole percent changes, and does not drain with the flashlight off', () => {
    const state = fresh();
    state.explorer.flashlight = true;
    expect(tick(state, 119)).toEqual([]); // under 1% in 6 seconds
    expect(types(tick(state, 2))).toContain('BATTERY');
    const off = fresh();
    off.explorer.flashlight = false;
    tick(off, 2000);
    expect(off.explorer.battery).toBe(100);
  });
});

describe('radio signal', () => {
  it('turns Critical within 3 tiles of a hazard and falls back when the Explorer moves away', () => {
    const state = dark();
    at(state, 10.5, 3.5); // exactly 3 tiles from the hazard
    expect(types(tick(state))).toContain('SIGNAL');
    expect(state.signal).toBe(SignalCondition.CRITICAL);
    at(state, 9.5, 3.5);
    tick(state);
    expect(state.signal).toBe(SignalCondition.WEAK); // the power is still out
  });

  it('is Weak in the dark, Critical near a hazard even in the dark, and Normal again once the power is back', () => {
    const state = dark();
    expect(state.signal).toBe(SignalCondition.WEAK);
    at(state, 12.5, 2.5);
    tick(state);
    expect(state.signal).toBe(SignalCondition.CRITICAL);
    const back = restored();
    expect(back.signal).toBe(SignalCondition.NORMAL);
  });

  it('stays where a development test signal pins it', () => {
    const state = fresh();
    state.signalPinned = SignalCondition.WEAK;
    state.signal = SignalCondition.WEAK;
    at(state, 12.5, 2.5);
    expect(types(tick(state))).not.toContain('SIGNAL');
    expect(state.signal).toBe(SignalCondition.WEAK);
  });
});

describe('unlocking still needs the card', () => {
  it('lets the Operator unlock only with the card and power', () => {
    const state = fresh();
    at(state, 3.5, 2.5);
    state.explored.set('4,2', { x: 4, y: 2 });
    requestUnlock(map, state, 'door-security');
    expect(() => unlock(map, state, 'door-security')).toThrow(expect.objectContaining({ code: ErrorCode.CARD_REQUIRED }));
    state.explorer.inventory.push('access-card');
    expect(unlock(map, state, 'door-security')).toBe(true);
  });
});
