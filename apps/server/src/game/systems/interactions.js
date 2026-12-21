// The E key. Only things the Explorer can see right now and can reach. Unknown and unseen ids
// get the same answer, so nobody can probe for hidden things.
import { EXPLORER, ErrorCode, InteractionResult, ObjectiveKey, ObjectiveStatus } from '@signal-lost/shared';
import { MissionPhase, ObjectType, countedStatus, moveTo } from '@signal-lost/game-core';
import { RoomError } from '../../modules/rooms/rooms.js';
import { viewOf } from '../state/match-state.js';
import { REACH, distance, useDoor } from './doors.js';
import { cancelHold, setObjective, startHold } from './mission.js';

const fail = (code, message) => new RoomError(code, message);
const take = (e, objectId) => e.collectedIds.push(objectId);
const roomNameAt = (map, { x, y }) => map.rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)?.name;

// Returns { result, doorId?, events }. `result` is the interaction:result payload for the Explorer.
export function interact(map, state, objectId) {
  const e = state.explorer;
  const events = [];
  const seen = viewOf(map, state).visibleObjects.find((o) => o.id === objectId);
  if (!seen || distance(e.position, seen) > REACH) throw fail(ErrorCode.OUT_OF_RANGE, 'Move closer first.');
  const done = (result, extra = {}) => ({ result: { objectId, result, ...extra }, events });

  const run = () => {
    switch (seen.type) {
      case 'DOOR': {
        const { doorId, ...result } = useDoor(map, state, objectId);
        return { result, doorId, events };
      }
      case ObjectType.ACCESS_CARD: // every card is kept; each locked door names the card it needs
        take(e, objectId);
        e.inventory.push(objectId);
        events.push({ type: 'ITEM', objectId });
        return done(InteractionResult.PICKED_UP);

      // A spare battery is used at once: +50%, never above 100%.
      case ObjectType.BATTERY:
        take(e, objectId);
        e.battery = Math.min(100, e.battery + EXPLORER.SPARE_BATTERY_PERCENT);
        events.push({ type: 'ITEM', objectId }, { type: 'BATTERY' });
        return done(InteractionResult.PICKED_UP);

      // Each research sample is taken once, on one E press.
      case ObjectType.RESEARCH_DATA: {
        if (e.inventory.includes(objectId)) throw fail(ErrorCode.OUT_OF_RANGE, 'Move closer first.');
        take(e, objectId);
        e.inventory.push(objectId);
        const samples = state.mission.counts[ObjectiveKey.RESEARCH_DATA];
        samples.done += 1;
        setObjective(state, ObjectiveKey.RESEARCH_DATA, countedStatus(samples, true), events, true);
        events.push({ type: 'ITEM', objectId });
        return done(InteractionResult.COLLECTED);
      }

      // Terminals: ask, wait for the Operator, then hold E to download. They only work when the power is back.
      case ObjectType.TERMINAL: {
        const status = state.terminals[objectId];
        if (state.mission.phase !== MissionPhase.POWER_RESTORED) return done(InteractionResult.LOCKED);
        if (status === 'DOWNLOADED') throw fail(ErrorCode.INVALID_PAYLOAD, 'The logs are already downloaded.');
        if (status === 'IDLE') {
          state.terminals[objectId] = 'REQUESTED';
          events.push({ type: 'TERMINAL_REQUEST', objectId, name: `${roomNameAt(map, seen) ?? 'Facility'} terminal` });
          return done(InteractionResult.REQUESTED);
        }
        if (status === 'REQUESTED') return done(InteractionResult.REQUESTED); // still waiting; the Operator was already told
        return done(InteractionResult.STARTED, { progress: startHold(state, objectId, 'TERMINAL', EXPLORER.TERMINAL_HOLD_MS, events) });
      }

      case ObjectType.GENERATOR: {
        const { mission } = state;
        if (mission.objectives[ObjectiveKey.GENERATOR] === ObjectiveStatus.COMPLETED) throw fail(ErrorCode.INVALID_PAYLOAD, 'The generator is already running.');
        if (mission.phase !== MissionPhase.POWER_FAILED) return done(InteractionResult.LOCKED); // still running: nothing to restart
        return done(InteractionResult.STARTED, { progress: startHold(state, objectId, 'GENERATOR', EXPLORER.GENERATOR_HOLD_MS, events) });
      }

      case ObjectType.EXTRACTION:
        if (state.mission.objectives[ObjectiveKey.EXTRACTION] !== ObjectiveStatus.AVAILABLE) return done(InteractionResult.LOCKED);
        moveTo(state.mission, MissionPhase.EXTRACTED);
        setObjective(state, ObjectiveKey.EXTRACTION, ObjectiveStatus.COMPLETED, events);
        events.push({ type: 'FINISH', reason: 'EXTRACTED' });
        return done(InteractionResult.EXTRACTED);

      default:
        throw fail(ErrorCode.INVALID_PAYLOAD, 'That cannot be used yet.');
    }
  };

  // Starting something that is not the current hold lets go of it.
  const outcome = run();
  if (state.mission.hold && state.mission.hold.objectId !== objectId) cancelHold(state, outcome.events);
  return outcome;
}
