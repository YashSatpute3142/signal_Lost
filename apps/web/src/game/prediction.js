// Client-side prediction. The player moves at once on their own screen; the server's answer
// then confirms it, or quietly corrects it. "pending" holds inputs the server has not used yet.
const MAX_PENDING = 60; // three seconds of walking

export function createPredictor() {
  let position = null;
  let nextSequence = 1;
  let pending = [];

  return {
    get position() {
      return position;
    },
    get pending() {
      return pending.length;
    },
    // Start (or start again) from a full snapshot.
    reset(server) {
      position = { ...server.position };
      nextSequence = server.sequence + 1;
      pending = [];
    },
    // Moves right now and remembers the input. Returns the numbered input to send.
    push(input, move) {
      const entry = { sequence: nextSequence, input };
      nextSequence += 1;
      position = move(position, input);
      pending.push(entry);
      if (pending.length > MAX_PENDING) pending.shift();
      return entry;
    },
    // The server said where it is after using input number server.sequence.
    // Forget what it already used, replay the rest on top, and report how far off we were.
    reconcile(server, move) {
      pending = pending.filter((entry) => entry.sequence > server.sequence);
      let next = { ...server.position };
      for (const { input } of pending) next = move(next, input);
      const error = Math.hypot(next.x - position.x, next.y - position.y);
      position = next;
      return error;
    },
  };
}
