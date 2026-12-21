import { OBJECTIVES } from '@signal-lost/shared';

// 1200000 -> "20:00". A started second still counts, so the clock never shows 00:00 while time is left.
export function formatTime(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

// Words as well as colour, so the state never depends on colour alone.
export const STATUS = Object.freeze({
  LOCKED: { label: 'LOCKED', color: 'text-dim' },
  AVAILABLE: { label: 'TO DO', color: 'text-text' },
  IN_PROGRESS: { label: 'IN PROGRESS', color: 'text-amber' },
  COMPLETED: { label: 'DONE', color: 'text-green' },
  FAILED: { label: 'NOT DONE', color: 'text-[#ff8a70]' },
});

// What the Explorer carries, in words. Cards and research samples are all that can be carried.
export function carryText(inventory) {
  const cards = inventory.filter((id) => id.startsWith('access-card')).map((id) => (id === 'access-card' ? 'Access card' : 'Extraction keycard'));
  const samples = inventory.filter((id) => id.startsWith('research-data')).length;
  return [...cards, samples > 0 && `Research samples ×${samples}`].filter(Boolean).join(', ');
}

export const objectiveTitle = (key) => OBJECTIVES.find((o) => o.key === key)?.title ?? key;
