const KEYS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

export const isGameKey = (code) => code in KEYS || code === 'Space';

// held is a Set of KeyboardEvent.code values.
export function readInput(held) {
  let x = 0;
  let y = 0;
  for (const code of held) {
    const [dx, dy] = KEYS[code] ?? [0, 0];
    x += dx;
    y += dy;
  }
  return { direction: { x: Math.sign(x), y: Math.sign(y) }, sprint: held.has('Space') };
}
