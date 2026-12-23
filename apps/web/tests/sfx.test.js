import { describe, expect, it } from 'vitest';
import { RATE, SOUNDS } from '../src/audio/sfx.js';

const LOOPS = ['alarmLoop', 'ambience', 'generatorLoop'];
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);

describe('generated sounds', () => {
  for (const [name, make] of Object.entries(SOUNDS)) {
    it(`${name} is a clean, audible sound`, () => {
      const samples = make();
      const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(samples.every(Number.isFinite)).toBe(true); // no broken maths
      expect(peak).toBeLessThanOrEqual(1); // never louder than the speaker can play
      expect(peak).toBeGreaterThan(0.2); // not silent
      expect(rms(samples)).toBeGreaterThan(0.01);
      expect(samples.length / RATE).toBeGreaterThan(0.04);
      expect(samples.length / RATE).toBeLessThan(12);
      expect(Math.abs(samples[0])).toBeLessThan(0.05); // starts and ends softly, so there is no click
      expect(Math.abs(samples.at(-1))).toBeLessThan(0.05);
    });
  }

  it.each(LOOPS)('%s repeats without a jump at the seam', (name) => {
    const s = SOUNDS[name]();
    const near = (i) => s[(i + s.length) % s.length];
    // The step across the seam is no bigger than a normal step inside the sound.
    const seam = Math.abs(near(0) - near(-1));
    let biggest = 0;
    for (let i = 1; i < 4000; i += 1) biggest = Math.max(biggest, Math.abs(s[i + 5000] - s[i + 4999]));
    expect(seam).toBeLessThan(Math.max(0.05, biggest * 2));
  });

  it('a sound is the same every time', () => {
    expect(SOUNDS.doorOpen()).toEqual(SOUNDS.doorOpen());
  });
});
