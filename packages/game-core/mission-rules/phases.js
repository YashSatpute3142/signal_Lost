// The mission state machine and the objectives it carries. Pure data, no sockets, no database.
import { ObjectiveKey, ObjectiveStatus } from '@signal-lost/shared';

export const MissionPhase = Object.freeze({
  RUNNING: 'RUNNING', // power is on, the Explorer has not passed the security door
  POWER_FAILED: 'POWER_FAILED', // lights and cameras off, alarm on, the generator can be restarted
  POWER_RESTORED: 'POWER_RESTORED', // the generator runs, extraction is open
  EXTRACTED: 'EXTRACTED', // the Explorer got out
  FAILED: 'FAILED', // time ran out or the Explorer went down
});

const NEXT = Object.freeze({
  RUNNING: ['POWER_FAILED', 'FAILED'],
  POWER_FAILED: ['POWER_RESTORED', 'FAILED'],
  POWER_RESTORED: ['EXTRACTED', 'FAILED'],
  EXTRACTED: [],
  FAILED: [],
});

export const canMoveTo = (from, to) => NEXT[from]?.includes(to) ?? false;

// `terminals` and `samples` are how many the facility has. Both objectives are counted.
export function createMission({ terminals = 0, samples = 0 } = {}) {
  return {
    phase: MissionPhase.RUNNING,
    objectives: {
      [ObjectiveKey.GENERATOR]: ObjectiveStatus.LOCKED,
      [ObjectiveKey.TERMINALS]: ObjectiveStatus.LOCKED, // opens when the power is back
      [ObjectiveKey.RESEARCH_DATA]: ObjectiveStatus.AVAILABLE,
      [ObjectiveKey.EXTRACTION]: ObjectiveStatus.LOCKED,
    },
    counts: {
      [ObjectiveKey.TERMINALS]: { done: 0, total: terminals },
      [ObjectiveKey.RESEARCH_DATA]: { done: 0, total: samples },
    },
    hold: null, // { objectId, kind, ms, step, duration } while the Explorer holds E at the generator or a terminal
    lockdownMs: null, // time left to restart the generator, from the power failure until the power is back
  };
}

// Changes the phase, but only along the allowed lines.
export function moveTo(mission, phase) {
  if (!canMoveTo(mission.phase, phase)) throw new Error(`The mission cannot go from ${mission.phase} to ${phase}.`);
  mission.phase = phase;
}

// Counted objectives also carry how many are done and how many there are.
export const objectiveList = (mission) => Object.values(ObjectiveKey).map((key) => ({ key, status: mission.objectives[key], ...mission.counts[key] }));

// COMPLETED when all are done, IN_PROGRESS after the first, otherwise open or still locked.
export function countedStatus({ done, total }, unlocked) {
  if (total > 0 && done >= total) return ObjectiveStatus.COMPLETED;
  if (done > 0) return ObjectiveStatus.IN_PROGRESS;
  return unlocked ? ObjectiveStatus.AVAILABLE : ObjectiveStatus.LOCKED;
}
