import { describe, expect, it } from 'vitest';
import { MatchOutcome, ObjectiveKey, ObjectiveStatus, ScoreKey, SignalCondition } from '@signal-lost/shared';
import { MissionPhase, canMoveTo, countedStatus, createMission, missionOutcome, moveTo, nearHazard, objectiveList, scoreMission, signalCondition, touchingHazard } from '../index.js';

const points = (result) => Object.fromEntries(result.breakdown.map((line) => [line.key, line.points]));

describe('score', () => {
  it('adds objectives, escape, seconds left and health when the Explorer escapes with everything', () => {
    const result = scoreMission({ generator: true, terminals: 2, samples: 3, escaped: true, remainingMs: 600500, health: 80 });
    expect(points(result)).toEqual({ GENERATOR: 500, TERMINALS: 300, RESEARCH_DATA: 300, ESCAPE: 500, TIME_BONUS: 600, HEALTH_BONUS: 240, DIFFICULTY_BONUS: 0 });
    expect(result.score).toBe(2440);
    expect(result.breakdown.find((l) => l.key === ScoreKey.TIME_BONUS).amount).toBe(600); // whole seconds only
    expect(result.breakdown.find((l) => l.key === ScoreKey.TERMINALS).amount).toBe(2);
  });

  it('counts each terminal and each sample on its own', () => {
    const result = scoreMission({ generator: false, terminals: 1, samples: 2, escaped: false, remainingMs: 0, health: 100 });
    expect(points(result)).toMatchObject({ TERMINALS: 150, RESEARCH_DATA: 200 });
    expect(result.breakdown.filter((l) => l.earned).map((l) => l.key)).toEqual(['TERMINALS', 'RESEARCH_DATA']);
  });

  it('keeps the objective points on failure and gives no escape, time or health bonus', () => {
    const result = scoreMission({ generator: true, terminals: 2, samples: 3, escaped: false, remainingMs: 300000, health: 100 });
    expect(result.score).toBe(1100);
    expect(points(result)).toMatchObject({ ESCAPE: 0, TIME_BONUS: 0, HEALTH_BONUS: 0 });
    expect(result.breakdown.filter((l) => l.earned).map((l) => l.key)).toEqual(['GENERATOR', 'TERMINALS', 'RESEARCH_DATA']);
    expect(scoreMission({ generator: false, terminals: 0, samples: 0, escaped: false, remainingMs: 0, health: 0 }).score).toBe(0);
  });

  it('always lists the same seven lines, in the same order', () => {
    const keys = scoreMission({ generator: false, terminals: 0, samples: 0, escaped: false, remainingMs: 0, health: 0 }).breakdown.map((l) => l.key);
    expect(keys).toEqual(Object.values(ScoreKey));
    expect(keys).toHaveLength(7);
  });

  it('multiplies everything earned on Hard and Death, and shows it as its own line', () => {
    const base = { generator: true, terminals: 2, samples: 3, escaped: true, remainingMs: 300000, health: 100 };
    const easy = scoreMission(base);
    const hard = scoreMission({ ...base, multiplier: 1.5 });
    const death = scoreMission({ ...base, multiplier: 2 });
    expect(hard.score).toBe(Math.round(easy.score * 1.5));
    expect(death.score).toBe(easy.score * 2);
    expect(points(death).DIFFICULTY_BONUS).toBe(easy.score);
    expect(hard.breakdown.at(-1)).toMatchObject({ key: ScoreKey.DIFFICULTY_BONUS, earned: true, amount: 1.5 });
    expect(easy.breakdown.at(-1)).toMatchObject({ points: 0, earned: false });
  });

  it('never scores negative time or health', () => {
    expect(scoreMission({ generator: true, terminals: 0, samples: 0, escaped: true, remainingMs: -5000, health: -10 }).score).toBe(1000);
  });

  it('picks the outcome: every sample is success, fewer is partial, no escape is failure', () => {
    expect(missionOutcome({ escaped: true, samples: 3, totalSamples: 3 })).toBe(MatchOutcome.SUCCESS);
    expect(missionOutcome({ escaped: true, samples: 2, totalSamples: 3 })).toBe(MatchOutcome.PARTIAL_SUCCESS);
    expect(missionOutcome({ escaped: true, samples: 0, totalSamples: 3 })).toBe(MatchOutcome.PARTIAL_SUCCESS);
    expect(missionOutcome({ escaped: false, samples: 3, totalSamples: 3 })).toBe(MatchOutcome.FAILURE);
  });
});

describe('mission phases', () => {
  it('starts with everything locked except the research samples, with the counts', () => {
    const mission = createMission({ terminals: 2, samples: 3 });
    expect(mission.phase).toBe(MissionPhase.RUNNING);
    expect(mission.lockdownMs).toBeNull();
    expect(objectiveList(mission)).toEqual([
      { key: ObjectiveKey.GENERATOR, status: ObjectiveStatus.LOCKED },
      { key: ObjectiveKey.TERMINALS, status: ObjectiveStatus.LOCKED, done: 0, total: 2 },
      { key: ObjectiveKey.RESEARCH_DATA, status: ObjectiveStatus.AVAILABLE, done: 0, total: 3 },
      { key: ObjectiveKey.EXTRACTION, status: ObjectiveStatus.LOCKED },
    ]);
  });

  it('works out the status of a counted objective', () => {
    expect(countedStatus({ done: 0, total: 2 }, false)).toBe(ObjectiveStatus.LOCKED);
    expect(countedStatus({ done: 0, total: 2 }, true)).toBe(ObjectiveStatus.AVAILABLE);
    expect(countedStatus({ done: 1, total: 2 }, true)).toBe(ObjectiveStatus.IN_PROGRESS);
    expect(countedStatus({ done: 2, total: 2 }, true)).toBe(ObjectiveStatus.COMPLETED);
    expect(countedStatus({ done: 0, total: 0 }, true)).toBe(ObjectiveStatus.AVAILABLE); // nothing to do is not "done"
  });

  it('only moves forward along the allowed lines', () => {
    const mission = createMission();
    expect(() => moveTo(mission, MissionPhase.EXTRACTED)).toThrow(); // no skipping the power failure
    expect(() => moveTo(mission, MissionPhase.POWER_RESTORED)).toThrow();
    moveTo(mission, MissionPhase.POWER_FAILED);
    moveTo(mission, MissionPhase.POWER_RESTORED);
    expect(canMoveTo(MissionPhase.POWER_RESTORED, MissionPhase.POWER_FAILED)).toBe(false); // the power fails once
    moveTo(mission, MissionPhase.EXTRACTED);
    expect(() => moveTo(mission, MissionPhase.FAILED)).toThrow(); // an ended mission stays ended
  });

  it('can fail from any running phase', () => {
    for (const phase of [MissionPhase.RUNNING, MissionPhase.POWER_FAILED, MissionPhase.POWER_RESTORED]) expect(canMoveTo(phase, MissionPhase.FAILED)).toBe(true);
    expect(canMoveTo(MissionPhase.FAILED, MissionPhase.RUNNING)).toBe(false);
  });
});

describe('hazards and signal', () => {
  const map = { objects: [{ id: 'h', type: 'HAZARD', x: 10, y: 10 }, { id: 'c', type: 'ACCESS_CARD', x: 2, y: 2 }] };
  it('touches a hazard only on its own tile', () => {
    expect(touchingHazard(map, { x: 10.5, y: 10.5 })).toBe(true);
    expect(touchingHazard(map, { x: 10.99, y: 10.01 })).toBe(true);
    expect(touchingHazard(map, { x: 11.01, y: 10.5 })).toBe(false);
    expect(touchingHazard(map, { x: 2.5, y: 2.5 })).toBe(false); // an item is not a hazard
  });

  it('is near damaged equipment within 3 tiles, measured tile middle to tile middle', () => {
    expect(nearHazard(map, { x: 13.5, y: 10.5 })).toBe(true); // exactly 3 tiles
    expect(nearHazard(map, { x: 13.6, y: 10.5 })).toBe(false);
    expect(nearHazard(map, { x: 12.5, y: 12.5 })).toBe(true); // 2.83 tiles on the diagonal
    expect(nearHazard(map, { x: 13.5, y: 13.5 })).toBe(false); // 4.24
    expect(nearHazard({ objects: [] }, { x: 1, y: 1 })).toBe(false);
  });

  it('Critical beats Weak, Weak lasts while the power is out', () => {
    expect(signalCondition({ powerFailed: false, nearDamage: false })).toBe(SignalCondition.NORMAL);
    expect(signalCondition({ powerFailed: true, nearDamage: false })).toBe(SignalCondition.WEAK);
    expect(signalCondition({ powerFailed: true, nearDamage: true })).toBe(SignalCondition.CRITICAL);
    expect(signalCondition({ powerFailed: false, nearDamage: true })).toBe(SignalCondition.CRITICAL);
  });
});
