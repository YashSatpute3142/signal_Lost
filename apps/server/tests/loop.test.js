import { describe, expect, it } from 'vitest';
import { createLoop } from '../src/game/engine/loop.js';

function fakeClock() {
  let time = 0;
  let task = null;
  return {
    now: () => time,
    schedule: (fn, delay) => { task = { fn, at: time + delay }; return task; },
    cancel: () => { task = null; },
    run(untilMs) {
      while (task && task.at <= untilMs) { const t = task; task = null; time = Math.max(time, t.at); t.fn(); }
      time = untilMs;
    },
    advance(ms) { time += ms; },
  };
}

describe('tick loop', () => {
  it('ticks 20 times a second without drifting', () => {
    const clock = fakeClock();
    let ticks = 0;
    const loop = createLoop({ tickMs: 50, onTick: () => { ticks += 1; }, ...clock });
    loop.start();
    clock.run(10000);
    expect(ticks).toBe(200);
  });

  it('catches up after a short stall, but never races to make up a long one', () => {
    const clock = fakeClock();
    let ticks = 0;
    const loop = createLoop({ tickMs: 50, onTick: () => { ticks += 1; }, ...clock });
    loop.start();
    clock.run(100);
    expect(ticks).toBe(2);
    clock.advance(120); // the event loop was blocked
    clock.run(220);
    expect(ticks).toBeGreaterThanOrEqual(4);
    const before = ticks;
    clock.advance(5000);
    clock.run(5300);
    expect(ticks - before).toBeLessThanOrEqual(8); // 5 to catch up, a few more for the 300 ms that really pass
  });

  it('stops', () => {
    const clock = fakeClock();
    let ticks = 0;
    const loop = createLoop({ tickMs: 50, onTick: () => { ticks += 1; }, ...clock });
    loop.start();
    clock.run(100);
    loop.stop();
    clock.run(1000);
    expect(ticks).toBe(2);
    expect(loop.running).toBe(false);
  });
});
