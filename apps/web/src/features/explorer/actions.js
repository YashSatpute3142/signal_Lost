import { EVENTS } from '@signal-lost/shared';

const REACH = 1.5; // a little less than the server's, so the prompt never promises too much
const USABLE = new Set(['DOOR', 'ACCESS_CARD', 'BATTERY', 'RESEARCH_DATA', 'GENERATOR', 'EXTRACTION', 'TERMINAL']);

const take = (o, label, done) => ({ id: o.id, event: EVENTS.INTERACTION_REQUEST, label, done });

// What the E key would do here, using only what the Explorer can see. The server still decides.
// `objectives` is the mission's objective status by key, and `terminals` is what the Explorer knows of each terminal,
// so the prompt matches what the mission allows.
export function findAction({ visibleTiles, visibleObjects }, position, objectives = {}, terminals = {}) {
  let best = null;
  for (const o of visibleObjects) {
    const distance = Math.hypot(position.x - o.x - 0.5, position.y - o.y - 0.5);
    if (USABLE.has(o.type) && distance <= (best?.distance ?? REACH)) best = { ...o, distance };
  }
  if (!best) return null;
  switch (best.type) {
    case 'ACCESS_CARD': return take(best, best.id === 'access-card-2' ? 'Take extraction keycard' : 'Take access card');
    case 'BATTERY': return take(best, 'Take battery (+50%)', 'Battery inserted: +50%.');
    case 'RESEARCH_DATA': return take(best, 'Take research sample');
    case 'TERMINAL': {
      if (objectives.TERMINALS === undefined || objectives.TERMINALS === 'LOCKED') return { id: best.id, event: null, label: 'Terminal offline' }; // information only
      if (objectives.TERMINALS === 'COMPLETED' || terminals[best.id] === 'DONE') return null;
      if (terminals[best.id] === 'REQUESTED') return { id: best.id, event: null, label: 'Waiting for the Operator to approve…' };
      if (terminals[best.id] === 'APPROVED') return { ...take(best, 'to download the logs'), hold: true };
      return take(best, 'Request terminal access');
    }
    case 'GENERATOR': {
      // Only while the power is out and the generator still needs restarting.
      if (!['AVAILABLE', 'IN_PROGRESS'].includes(objectives.GENERATOR)) return null;
      return { ...take(best, 'to restart the generator'), hold: true };
    }
    case 'EXTRACTION':
      if (objectives.EXTRACTION === 'AVAILABLE') return take(best, 'Extract');
      if (objectives.EXTRACTION === 'COMPLETED') return null;
      return { id: best.id, event: null, label: 'Extraction offline: restart the generator' }; // information only
    default: {
      const type = visibleTiles.find((t) => t.x === best.x && t.y === best.y)?.type;
      if (type === 'DOOR_LOCKED') return { id: best.id, event: EVENTS.DOOR_UNLOCK_REQUEST, label: 'Ask Operator to unlock' };
      return { id: best.id, event: EVENTS.INTERACTION_REQUEST, label: type === 'DOOR_OPEN' ? 'Close door' : 'Open door' };
    }
  }
}
