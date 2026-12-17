import { EVENTS } from '@signal-lost/shared';

const REACH = 1.5; // a little less than the server's, so the prompt never promises too much

// What the E key would do here, using only what the Explorer can see. The server still decides.
export function findAction({ visibleTiles, visibleObjects }, position) {
  let best = null;
  for (const o of visibleObjects) {
    const distance = Math.hypot(position.x - o.x - 0.5, position.y - o.y - 0.5);
    if ((o.type === 'DOOR' || o.type === 'ACCESS_CARD') && distance <= (best?.distance ?? REACH)) best = { ...o, distance };
  }
  if (!best) return null;
  if (best.type === 'ACCESS_CARD') return { id: best.id, event: EVENTS.INTERACTION_REQUEST, label: 'Take access card' };
  const type = visibleTiles.find((t) => t.x === best.x && t.y === best.y)?.type;
  if (type === 'DOOR_LOCKED') return { id: best.id, event: EVENTS.DOOR_UNLOCK_REQUEST, label: 'Ask Operator to unlock' };
  return { id: best.id, event: EVENTS.INTERACTION_REQUEST, label: type === 'DOOR_OPEN' ? 'Close door' : 'Open door' };
}
