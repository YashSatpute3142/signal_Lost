// A fixed-rate loop that corrects its own drift, so 20 ticks per second stay 20 ticks per second.
export function createLoop({ tickMs, onTick, now = () => performance.now(), schedule = setTimeout, cancel = clearTimeout, maxCatchUp = 5 }) {
  let timer = null;
  let next = 0;

  function run() {
    let count = 0;
    while (now() >= next && count < maxCatchUp) {
      onTick();
      next += tickMs;
      count += 1;
    }
    if (now() >= next) next = now() + tickMs; // far too late: skip ahead instead of racing to catch up
    timer = schedule(run, Math.max(0, next - now()));
    timer?.unref?.();
  }

  return {
    start() {
      if (timer) return;
      next = now() + tickMs;
      timer = schedule(run, tickMs);
      timer?.unref?.();
    },
    stop() {
      if (timer) cancel(timer);
      timer = null;
    },
    get running() {
      return timer !== null;
    },
  };
}
