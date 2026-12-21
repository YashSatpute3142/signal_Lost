// Mission rules that run every tick: power failure, lockdown, hazards, flashlight battery, holds (generator, terminals)
// and the radio signal. They change the match state and return a list of events. The session turns those into
// messages and saves.
import { EXPLORER, ErrorCode, GAME, MISSION, ObjectiveKey, ObjectiveStatus } from '@signal-lost/shared';
import { MissionPhase, countedStatus, moveTo, nearHazard, signalCondition, touchingHazard } from '@signal-lost/game-core';
import { RoomError } from '../../modules/rooms/rooms.js';
import { REACH, distance } from './doors.js';

export const TICK_MS = 1000 / GAME.TICK_RATE;

// Sets an objective and tells everyone, with its counts if it has them. Nothing is sent if nothing changed,
// unless the count changed (`counted`).
export function setObjective(state, key, status, events, counted = false) {
  const { mission } = state;
  if (mission.objectives[key] === status && !counted) return;
  mission.objectives[key] = status;
  if (status === ObjectiveStatus.COMPLETED) (mission.completedAt ??= {})[key] = new Date();
  events.push({ type: 'OBJECTIVE', key, status, ...mission.counts[key] });
}

// Extraction opens when the generator runs and every log is downloaded.
function openExtractionIfReady(state, events) {
  const { objectives } = state.mission;
  if (objectives[ObjectiveKey.GENERATOR] === ObjectiveStatus.COMPLETED && objectives[ObjectiveKey.TERMINALS] === ObjectiveStatus.COMPLETED
    && objectives[ObjectiveKey.EXTRACTION] === ObjectiveStatus.LOCKED) setObjective(state, ObjectiveKey.EXTRACTION, ObjectiveStatus.AVAILABLE, events);
}

// Starts a hold, or keeps the one that is running. Holding something else lets go of the first.
export function startHold(state, objectId, kind, duration, events) {
  const { mission } = state;
  if (mission.hold && mission.hold.objectId !== objectId) cancelHold(state, events);
  if (!mission.hold) {
    mission.hold = { objectId, kind, ms: 0, step: 0, duration };
    if (kind === 'GENERATOR') setObjective(state, ObjectiveKey.GENERATOR, ObjectiveStatus.IN_PROGRESS, events);
  }
  return mission.hold.ms / mission.hold.duration;
}

// Stops the hold, if there is one.
export function cancelHold(state, events) {
  const { hold } = state.mission;
  if (!hold) return;
  state.mission.hold = null;
  events.push({ type: 'HOLD_CANCELLED', objectId: hold.objectId });
  if (hold.kind === 'GENERATOR' && state.mission.objectives[ObjectiveKey.GENERATOR] === ObjectiveStatus.IN_PROGRESS) {
    setObjective(state, ObjectiveKey.GENERATOR, ObjectiveStatus.AVAILABLE, events);
  }
}

function failPower(state, config, events) {
  moveTo(state.mission, MissionPhase.POWER_FAILED);
  state.facility.power = false;
  state.facility.alarm = true;
  state.mission.lockdownMs = config.lockdownMs ?? MISSION.LOCKDOWN_MS; // the generator has to run before this reaches zero
  setObjective(state, ObjectiveKey.GENERATOR, ObjectiveStatus.AVAILABLE, events);
  events.push({ type: 'POWER', power: false });
}

function restorePower(state, objectId, events) {
  const { mission } = state;
  moveTo(mission, MissionPhase.POWER_RESTORED);
  mission.hold = null;
  mission.lockdownMs = null;
  state.facility.power = true;
  state.facility.alarm = false;
  setObjective(state, ObjectiveKey.GENERATOR, ObjectiveStatus.COMPLETED, events);
  // The terminals boot with the network. A facility without terminals has nothing to download.
  const logs = mission.counts[ObjectiveKey.TERMINALS];
  setObjective(state, ObjectiveKey.TERMINALS, logs.total === 0 ? ObjectiveStatus.COMPLETED : countedStatus(logs, true), events);
  openExtractionIfReady(state, events);
  events.push({ type: 'RESTORED', objectId }, { type: 'POWER', power: true });
}

function downloadTerminal(state, objectId, events) {
  const { mission } = state;
  mission.hold = null;
  state.terminals[objectId] = 'DOWNLOADED';
  const logs = mission.counts[ObjectiveKey.TERMINALS];
  logs.done += 1;
  setObjective(state, ObjectiveKey.TERMINALS, countedStatus(logs, true), events, true);
  openExtractionIfReady(state, events);
  events.push({ type: 'COLLECTED', objectId }, { type: 'TERMINAL_DOWNLOADED', objectId });
}

// The Operator says yes to a terminal request. Returns the events to send.
export function approveTerminal(state, terminalId) {
  if (state.terminals[terminalId] !== 'REQUESTED') throw new RoomError(ErrorCode.INVALID_PAYLOAD, 'That terminal has no request waiting.');
  state.terminals[terminalId] = 'APPROVED';
  return [{ type: 'TERMINAL_APPROVED', objectId: terminalId }];
}

// One tick of the mission. The match must be running (a paused match does not tick at all).
export function tickMission(map, config, state) {
  const events = [];
  const e = state.explorer;
  const { mission } = state;

  if (!e.alive) {
    cancelHold(state, events);
    return events;
  }

  // Passing the security door cuts the power.
  if (mission.phase === MissionPhase.RUNNING) {
    const door = map.doors.find((d) => d.id === config.powerFailureDoor);
    if (door && Math.floor(e.position.x) > door.x) failPower(state, config, events);
  }

  // Lockdown: no generator, no mission.
  if (mission.lockdownMs !== null) {
    mission.lockdownMs = Math.max(0, mission.lockdownMs - TICK_MS);
    if (mission.lockdownMs === 0) {
      cancelHold(state, events);
      events.push({ type: 'FINISH', reason: 'LOCKDOWN' });
      return events;
    }
  }

  // A hazard hurts once, then the Explorer is protected for a moment.
  e.hazardImmuneMs = Math.max(0, e.hazardImmuneMs - TICK_MS);
  if (e.hazardImmuneMs === 0 && touchingHazard(map, e.position)) {
    e.health = Math.max(0, e.health - EXPLORER.HAZARD_DAMAGE);
    e.hazardImmuneMs = EXPLORER.HAZARD_IMMUNITY_MS;
    events.push({ type: 'DAMAGE' });
    if (e.health === 0) {
      e.alive = false;
      cancelHold(state, events);
      events.push({ type: 'FINISH', reason: 'EXPLORER_DOWN' });
      return events;
    }
  }

  // The flashlight drains while it is on.
  if (e.flashlight && e.battery > 0) {
    const before = Math.ceil(e.battery);
    e.battery = Math.max(0, e.battery - 100 / (EXPLORER.FLASHLIGHT_DURATION_MS / TICK_MS));
    if (e.battery === 0) e.flashlight = false;
    if (Math.ceil(e.battery) !== before) events.push({ type: 'BATTERY' });
  }

  // Holding E at the generator or a terminal.
  const { hold } = mission;
  if (hold) {
    const target = map.objects.find((o) => o.id === hold.objectId);
    if (distance(e.position, target) > REACH) cancelHold(state, events);
    else {
      hold.ms += TICK_MS;
      if (hold.ms >= hold.duration) (hold.kind === 'GENERATOR' ? restorePower : downloadTerminal)(state, hold.objectId, events);
      else if (Math.floor(hold.ms / MISSION.PROGRESS_STEP_MS) > hold.step) {
        hold.step = Math.floor(hold.ms / MISSION.PROGRESS_STEP_MS);
        events.push({ type: 'HOLD', objectId: hold.objectId, progress: hold.ms / hold.duration });
      }
    }
  }

  // The radio signal follows the power and the hazards, unless a test signal pins it.
  const signal = state.signalPinned ?? signalCondition({ powerFailed: !state.facility.power, nearDamage: nearHazard(map, e.position) });
  if (signal !== state.signal) {
    state.signal = signal;
    events.push({ type: 'SIGNAL', condition: signal });
  }
  return events;
}
