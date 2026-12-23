import { facingFor, movePlayer } from '@signal-lost/game-core';

// Advances a match by exactly one tick. input is the one queued input for this tick, or undefined.
export function advance(map, state, input) {
  state.tick += 1;
  const explorer = state.explorer;
  if (!input) return { processed: false, moved: false };

  explorer.sequence = input.sequence;
  if (!explorer.alive) return { processed: true, moved: false };
  explorer.facing = facingFor(input.direction, explorer.facing);
  const { position } = movePlayer({
    map,
    doorStates: state.doorStates,
    position: explorer.position,
    direction: input.direction,
    sprint: input.sprint,
  });
  const moved = position.x !== explorer.position.x || position.y !== explorer.position.y;
  explorer.position = position;
  return { processed: true, moved };
}
