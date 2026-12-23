// Every sound in the game is calculated here from maths, so there are no audio files and no licences.
// A sound is a list of numbers (samples) between -1 and 1. The engine in engine.js plays them.
export const RATE = 44100;
const TAU = Math.PI * 2;

// ---- small tools -----------------------------------------------------------------------------------------------

// Builds a sound of the given length. fn gets the time in seconds and the sample number.
const make = (seconds, fn) => {
  const out = new Float32Array(Math.floor(seconds * RATE));
  for (let i = 0; i < out.length; i += 1) out[i] = fn(i / RATE, i);
  return out;
};
const sine = (hz, t) => Math.sin(TAU * hz * t);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Starts quickly (attack) and fades out (decay). Zero before the sound starts.
const pluck = (t, attack, decay) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-t / decay));

// Steady random hiss. The same every time, so a sound never changes between plays.
function noiseSource(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s / 2147483647) * 2 - 1;
  };
}
// A filter that lets only low sounds through (cut: 0 to 1, small = darker).
const lowpass = () => {
  let y = 0;
  return (x, cut) => (y += cut * (x - y));
};
// And one that lets only high sounds through.
const highpass = () => {
  let low = 0;
  return (x, cut) => {
    low += cut * (x - low);
    return x - low;
  };
};
// Wobbling pitch: a sound that follows a changing frequency.
const sweep = () => {
  let phase = 0;
  return (hz) => Math.sin(TAU * (phase += hz / RATE));
};
const square = (hz, t, width = 0.5) => (((hz * t) % 1) < width ? 1 : -1);

// Rooms echo. A few delays that feed back into themselves give a small metal room (Schroeder reverb).
function reverb(input, { seconds = 0.5, mix = 0.25, size = 1 } = {}) {
  const out = new Float32Array(input.length + Math.floor(seconds * RATE));
  out.set(input);
  const wet = new Float32Array(out.length);
  for (const [ms, gain] of [[29.7, 0.77], [37.1, 0.73], [41.1, 0.71], [43.7, 0.69]]) {
    const delay = Math.floor((ms / 1000) * RATE * size);
    const feedback = Math.pow(gain, 1 / Math.max(0.3, seconds * 2));
    const line = new Float32Array(out.length);
    for (let i = 0; i < out.length; i += 1) {
      const x = i < input.length ? input[i] : 0;
      line[i] = x + (i >= delay ? line[i - delay] * feedback : 0);
      wet[i] += line[i] * 0.25;
    }
  }
  for (let i = 0; i < out.length; i += 1) out[i] = out[i] * (1 - mix * 0.5) + wet[i] * mix;
  return out;
}

// Sets the loudest point to a fixed level and softens the first and last few thousandths of a second (no clicks).
function finish(samples, peak = 0.9) {
  let max = 0;
  for (const v of samples) max = Math.max(max, Math.abs(v));
  const gain = max > 0 ? peak / max : 1;
  const edge = Math.floor(0.004 * RATE);
  for (let i = 0; i < samples.length; i += 1) {
    const fade = Math.min(1, i / edge, (samples.length - 1 - i) / edge);
    samples[i] = clamp(samples[i] * gain * fade, -1, 1);
  }
  return samples;
}
// Makes a sound that can repeat forever: the end is mixed into the start so no seam is heard.
function loopable(samples, seconds = 0.4) {
  const fade = Math.floor(seconds * RATE);
  const length = samples.length - fade;
  const out = samples.slice(0, length);
  for (let i = 0; i < fade; i += 1) {
    const k = i / fade;
    out[i] = samples[i] * k + samples[length + i] * (1 - k);
  }
  return out;
}

// ---- the sounds ------------------------------------------------------------------------------------------------

// One footstep on metal grating. Two versions, so walking does not sound like a machine.
const step = (seed, pitch) => () => {
  const n = noiseSource(seed);
  const lp = lowpass();
  const hp = highpass();
  return finish(make(0.22, (t) => {
    const thud = sine(pitch - t * 140, t) * pluck(t, 0.002, 0.03) * 0.9;
    const scuff = lp(n(), 0.3) * pluck(t, 0.003, 0.035) * 0.8;
    const ring = sine(1180 + seed * 40, t) * pluck(t, 0.001, 0.018) * 0.07 + hp(n(), 0.5) * pluck(t, 0.001, 0.008) * 0.12;
    return thud + scuff + ring;
  }), 0.8);
};

const doorOpen = () => {
  const n = noiseSource(3);
  const lp = lowpass();
  const whine = sweep();
  const raw = make(1.3, (t) => {
    const hiss = lp(n(), 0.18 + 0.2 * Math.min(1, t / 0.2)) * pluck(t, 0.04, 0.3) * (t < 0.9 ? 1 : 0) * 0.65;
    const servo = whine(150 + 90 * Math.min(1, t / 0.55)) * (t < 0.62 ? Math.min(1, t / 0.05) * Math.min(1, (0.62 - t) / 0.1) : 0) * 0.3;
    const lock = (sine(64, t - 0.66) + n() * 0.5) * pluck(t - 0.66, 0.002, 0.06) * 0.75;
    return hiss + servo + lock;
  });
  return finish(reverb(raw, { seconds: 0.35, mix: 0.3 }));
};

const doorClose = () => {
  const n = noiseSource(4);
  const lp = lowpass();
  const whine = sweep();
  const raw = make(1.1, (t) => {
    const servo = whine(230 - 90 * Math.min(1, t / 0.45)) * (t < 0.48 ? Math.min(1, t / 0.04) * Math.min(1, (0.48 - t) / 0.08) : 0) * 0.28;
    const hiss = lp(n(), 0.25) * pluck(t, 0.02, 0.18) * (t < 0.5 ? 1 : 0) * 0.5;
    const clang = (sine(52, t - 0.5) * 0.9 + n() * 0.45 + sine(310, t - 0.5) * 0.12) * pluck(t - 0.5, 0.001, 0.09);
    return hiss + servo + clang;
  });
  return finish(reverb(raw, { seconds: 0.45, mix: 0.32 }));
};

// The door says no: two harsh buzzes and a click.
const doorLocked = () => finish(make(0.5, (t) => {
  const buzz = (start) => square(150, t) * 0.5 * pluck(t - start, 0.003, 0.07) * (t - start < 0.14 ? 1 : 0);
  return (buzz(0) + buzz(0.18)) * 0.7 + sine(900, t - 0.36) * pluck(t - 0.36, 0.001, 0.015) * 0.5;
}), 0.7);

const note = (hz, t, start, decay = 0.25, level = 1) => {
  const u = t - start;
  return (sine(hz, u) + sine(hz * 2.003, u) * 0.3 + sine(hz * 3.01, u) * 0.1) * pluck(u, 0.004, decay) * level;
};

const cardPickup = () => finish(reverb(make(0.9, (t) => note(784, t, 0, 0.18, 0.5) + note(1175, t, 0.09, 0.3, 0.5) + note(2350, t, 0.09, 0.08, 0.08)), { seconds: 0.5, mix: 0.3 }), 0.85);

const batteryPickup = () => {
  const n = noiseSource(8);
  return finish(reverb(make(0.8, (t) => {
    const arp = note(392, t, 0, 0.12, 0.5) + note(523, t, 0.07, 0.12, 0.5) + note(659, t, 0.14, 0.12, 0.5) + note(784, t, 0.21, 0.3, 0.55);
    const zap = n() * pluck(t, 0.001, 0.02) * 0.35;
    return arp + zap;
  }), { seconds: 0.3, mix: 0.2 }), 0.85);
};

// A research sample: glass, and a small bubble.
const sampleCollected = () => finish(reverb(make(1.1, (t) => {
  const glass = (sine(1568, t) + sine(2349, t) * 0.5 + sine(3136, t) * 0.25) * pluck(t, 0.002, 0.35) * 0.4;
  const bubble = sine(500 + 1200 * clamp((t - 0.12) / 0.06, 0, 1) ** 2, t - 0.12) * pluck(t - 0.12, 0.004, 0.04) * (t > 0.12 ? 0.6 : 0);
  return glass + bubble + note(659, t, 0.05, 0.4, 0.3);
}), { seconds: 0.6, mix: 0.35 }), 0.85);

// Terminal: a quick run of data chirps.
const terminalChirp = () => {
  const n = noiseSource(9);
  return finish(make(0.7, (t) => {
    let v = 0;
    for (let k = 0; k < 7; k += 1) {
      const start = k * 0.08;
      const hz = [900, 1400, 1100, 1700, 800, 1500, 1250][k];
      v += sine(hz, t - start) * pluck(t - start, 0.002, 0.03) * (t >= start && t < start + 0.07 ? 0.5 : 0);
    }
    return v + n() * 0.02;
  }), 0.6);
};
const terminalDone = () => finish(reverb(make(1.0, (t) => note(523, t, 0, 0.2, 0.5) + note(659, t, 0.12, 0.2, 0.5) + note(784, t, 0.24, 0.5, 0.6)), { seconds: 0.4, mix: 0.25 }), 0.8);

// A turning engine that gets faster, then settles.
const generatorStart = () => {
  const n = noiseSource(10);
  const lp = lowpass();
  const osc = sweep();
  const osc2 = sweep();
  return finish(make(3.6, (t) => {
    const g = Math.min(1, t / 2.6);
    const hz = 18 + 62 * g * g;
    const rough = 0.6 + 0.4 * Math.sin(TAU * hz * 0.5 * t);
    const body = osc(hz) * 0.55 + osc2(hz * 2) * 0.25;
    const grit = lp(n(), 0.07 + 0.1 * g) * 0.9 * rough;
    const clunk = (sine(45, t - 2.7) + n() * 0.4) * pluck(t - 2.7, 0.002, 0.08) * 0.8;
    return (body + grit) * (0.35 + 0.65 * g) * Math.min(1, t / 0.1, (3.6 - t) / 0.5) + clunk;
  }), 0.9);
};

// The generator running: a seamless loop of heavy rumble.
const generatorLoop = () => {
  const n = noiseSource(11);
  const lp = lowpass();
  const length = 2;
  return finish(loopable(make(length + 0.4, (t) => {
    const f = 1 / length;
    const hz = 80;
    const stroke = 0.7 + 0.3 * Math.sin(TAU * 4 * f * t);
    return (sine(hz, t) * 0.5 + sine(hz * 2, t) * 0.3 + sine(hz * 3, t) * 0.12) * stroke + lp(n(), 0.09) * 0.6;
  })), 0.75);
};

const powerFail = () => {
  const n = noiseSource(12);
  const lp = lowpass();
  const osc = sweep();
  return finish(reverb(make(2.2, (t) => {
    const down = osc(420 * Math.exp(-t * 1.9) + 30) * 0.5;
    const thud = (sine(48, t) + lp(n(), 0.1)) * pluck(t, 0.004, 0.22) * 0.9;
    const pops = n() * pluck(t - 0.4, 0.001, 0.015) * 0.3 * (t > 0.4 ? 1 : 0) + n() * pluck(t - 0.9, 0.001, 0.02) * 0.25 * (t > 0.9 ? 1 : 0);
    return (down * Math.min(1, t * 20) * Math.exp(-t * 0.9)) + thud + pops;
  }), { seconds: 0.8, mix: 0.3 }));
};

const powerRestore = () => {
  const n = noiseSource(13);
  const osc = sweep();
  return finish(reverb(make(2.0, (t) => {
    const up = osc(60 * Math.pow(10, Math.min(1, t / 1.1))) * Math.min(1, t / 0.05) * (t < 1.15 ? 1 : Math.exp(-(t - 1.15) * 8)) * 0.4;
    const relay = (sine(70, t - 1.15) * 0.9 + n() * 0.5) * pluck(t - 1.15, 0.001, 0.07) * (t > 1.15 ? 1 : 0);
    const lights = (sine(100, t - 1.2) + sine(200, t - 1.2) * 0.5) * pluck(t - 1.2, 0.02, 0.5) * (t > 1.2 ? 0.25 : 0);
    return up + relay + lights + note(880, t, 1.3, 0.35, 0.3);
  }), { seconds: 0.5, mix: 0.25 }));
};

// The siren: a seamless two second loop.
const alarmLoop = () => {
  const osc = sweep();
  const make1 = make(2.6, (t) => {
    const u = (t % 1.3) / 1.3;
    const hz = u < 0.5 ? 480 + u * 2 * 320 : 800 - (u - 0.5) * 2 * 320;
    const wave = Math.tanh(osc(hz) * 2.2) * 0.5 + Math.tanh(sine(hz * 2, t) * 1.5) * 0.12;
    return wave;
  });
  return finish(loopable(make1, 0.3), 0.6);
};

// Facility air: low hum, a faint ventilation hiss and the odd far-away knock. Loops seamlessly.
const ambience = () => {
  const n = noiseSource(14);
  const lp = lowpass();
  const length = 10;
  return finish(loopable(make(length + 0.6, (t) => {
    const hum = sine(55, t) * 0.5 + sine(110, t) * 0.2 + sine(165.3, t) * 0.06;
    const vent = lp(n(), 0.03) * (0.5 + 0.35 * Math.sin(TAU * 0.1 * t));
    const knock = [3.1, 7.4].reduce((s, at) => s + (sine(85, t - at) + sine(171, t - at) * 0.4) * pluck(t - at, 0.003, 0.09) * 0.22, 0);
    const drip = sine(1700, t - 5.2) * pluck(t - 5.2, 0.001, 0.025) * 0.05 + sine(2100, t - 8.6) * pluck(t - 8.6, 0.001, 0.02) * 0.04;
    return hum * 0.55 + vent * 0.9 + knock + drip;
  }), 0.6), 0.5);
};

const hurt = () => {
  const n = noiseSource(15);
  const hp = highpass();
  return finish(make(0.8, (t) => {
    const crackle = hp(n(), 0.35) * (sine(55, t) > 0.1 ? 1 : 0.2) * pluck(t, 0.001, 0.15) * 0.9;
    const thud = sine(70 - t * 60, t) * pluck(t, 0.002, 0.12) * 0.9;
    const buzz = square(120, t) * pluck(t, 0.002, 0.25) * 0.25;
    return crackle + thud + buzz;
  }));
};

const heartbeat = () => finish(make(0.7, (t) => (sine(52, t) * pluck(t, 0.008, 0.07) + sine(46, t - 0.2) * pluck(t - 0.2, 0.008, 0.09) * (t > 0.2 ? 0.7 : 0)) * 0.9), 0.8);

const flashlightOn = () => finish(make(0.12, (t) => (sine(1400, t) * 0.3 + sine(220, t) * 0.5) * pluck(t, 0.001, 0.012) + sine(2600, t - 0.04) * pluck(t - 0.04, 0.001, 0.01) * 0.3), 0.6);
const flashlightOff = () => finish(make(0.1, (t) => (sine(1000, t) * 0.3 + sine(180, t) * 0.5) * pluck(t, 0.001, 0.012)), 0.55);

// Radio: a click, a burst of static and two short tones.
const radioIn = () => {
  const n = noiseSource(16);
  const hp = highpass();
  return finish(make(0.5, (t) => hp(n(), 0.3) * pluck(t, 0.002, 0.03) * 0.5 + (sine(1250, t - 0.04) * pluck(t - 0.04, 0.003, 0.05) + sine(1650, t - 0.16) * pluck(t - 0.16, 0.003, 0.08)) * (t > 0.04 ? 0.5 : 0) + hp(n(), 0.3) * pluck(t - 0.3, 0.002, 0.04) * (t > 0.3 ? 0.35 : 0)), 0.65);
};
const radioSend = () => {
  const n = noiseSource(17);
  const hp = highpass();
  return finish(make(0.2, (t) => hp(n(), 0.35) * pluck(t, 0.001, 0.025) * 0.5 + sine(980, t) * pluck(t, 0.002, 0.05) * 0.35), 0.5);
};
// Used when the signal turns bad: interference.
const radioStatic = () => {
  const n = noiseSource(18);
  const hp = highpass();
  return finish(make(0.7, (t) => hp(n(), 0.5) * (0.5 + 0.5 * Math.sin(TAU * 17 * t) * Math.sin(TAU * 5.3 * t)) * pluck(t, 0.01, 0.4) * 0.7), 0.5);
};

const uiHover = () => finish(make(0.05, (t) => sine(1800, t) * pluck(t, 0.001, 0.009)), 0.28);
const uiClick = () => finish(make(0.14, (t) => sine(620, t) * pluck(t, 0.001, 0.03) * 0.6 + sine(1240, t) * pluck(t, 0.001, 0.02) * 0.3 + sine(310, t) * pluck(t, 0.001, 0.05) * 0.4), 0.55);
const uiBack = () => finish(make(0.14, (t) => sine(440, t) * pluck(t, 0.001, 0.035) * 0.6 + sine(220, t) * pluck(t, 0.001, 0.05) * 0.4), 0.5);
const uiReady = () => finish(reverb(make(0.5, (t) => note(660, t, 0, 0.1, 0.5) + note(990, t, 0.08, 0.2, 0.5)), { seconds: 0.25, mix: 0.2 }), 0.7);

// Warm major chord rising, then a held bell: the Explorer got out.
const victory = () => finish(reverb(make(3.4, (t) => {
  const chord = [261.6, 329.6, 392, 523.3].map((hz, k) => note(hz, t, 0.12 * k, 1.4, 0.4)).reduce((a, b) => a + b, 0);
  return chord + note(1046.5, t, 0.5, 1.2, 0.18);
}), { seconds: 1.4, mix: 0.4 }), 0.85);
// Low, slow and unresolved: the mission failed.
const defeat = () => {
  const osc = sweep();
  const osc2 = sweep();
  return finish(reverb(make(3.8, (t) => {
    const fall = osc(196 * Math.exp(-t * 0.28)) * 0.35 + osc2(207.6 * Math.exp(-t * 0.28)) * 0.3;
    return fall * Math.min(1, t / 0.2) * Math.exp(-t * 0.45) + sine(55, t) * pluck(t, 0.01, 0.9) * 0.5;
  }), { seconds: 1.2, mix: 0.4 }), 0.8);
};

export const SOUNDS = {
  step1: step(5, 95),
  step2: step(6, 80),
  doorOpen, doorClose, doorLocked,
  cardPickup, batteryPickup, sampleCollected,
  terminalChirp, terminalDone,
  generatorStart, generatorLoop,
  powerFail, powerRestore,
  alarmLoop, ambience,
  hurt, heartbeat,
  flashlightOn, flashlightOff,
  radioIn, radioSend, radioStatic,
  uiHover, uiClick, uiBack, uiReady,
  victory, defeat,
};

