import { MISSION, SignalCondition } from '@signal-lost/shared';
import { ObjectType } from '../map/tiles.js';

const hazards = (map) => map.objects.filter((object) => object.type === ObjectType.HAZARD);

// Contact means the middle of the Explorer is on the hazard's tile.
export function touchingHazard(map, position) {
  const x = Math.floor(position.x);
  const y = Math.floor(position.y);
  return hazards(map).some((h) => h.x === x && h.y === y);
}

// "Near damaged equipment": within the range of any hazard, measured from tile middle to tile middle.
export function nearHazard(map, position, range = MISSION.CRITICAL_SIGNAL_RANGE) {
  return hazards(map).some((h) => Math.hypot(position.x - (h.x + 0.5), position.y - (h.y + 0.5)) <= range);
}

// Critical beats Weak. Weak lasts while the power is out.
export function signalCondition({ powerFailed, nearDamage }) {
  if (nearDamage) return SignalCondition.CRITICAL;
  return powerFailed ? SignalCondition.WEAK : SignalCondition.NORMAL;
}
