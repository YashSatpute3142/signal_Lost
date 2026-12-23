// Plays the sounds from sfx.js. Browsers only allow sound after the player has clicked or pressed a key,
// so the audio system is created on the first such action (see unlock).
import { useSettings } from '../settings.js';
import { RATE, SOUNDS } from './sfx.js';

let ctx = null;
let master = null;
const buffers = new Map();
const loops = new Map();

const Context = typeof window === 'undefined' ? null : window.AudioContext ?? window.webkitAudioContext;
// A slider that feels even: the ear hears loudness on a curve, so the volume is squared.
const level = () => {
  const { sound, volume } = useSettings.getState();
  return sound ? volume * volume : 0;
};

function create() {
  if (ctx || !Context) return ctx;
  ctx = new Context();
  const squash = ctx.createDynamicsCompressor(); // keeps many sounds at once from distorting
  squash.threshold.value = -14;
  squash.ratio.value = 6;
  master = ctx.createGain();
  master.gain.value = level();
  master.connect(squash).connect(ctx.destination);
  useSettings.subscribe(() => master.gain.setTargetAtTime(level(), ctx.currentTime, 0.03));
  return ctx;
}

// Call from a click or key press. Safe to call many times.
export function unlock() {
  if (!create()) return;
  if (ctx.state === 'suspended') ctx.resume();
}

function bufferOf(name) {
  let buffer = buffers.get(name);
  if (!buffer) {
    const samples = SOUNDS[name]();
    buffer = ctx.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    buffers.set(name, buffer);
  }
  return buffer;
}

// Makes the sounds ready one at a time, so the first door or pickup does not stutter the game.
export function warmUp(names = Object.keys(SOUNDS)) {
  if (!ctx) return;
  const [name, ...rest] = names;
  if (!name) return;
  bufferOf(name);
  setTimeout(() => warmUp(rest), 30);
}

export function play(name, { gain = 1, rate = 1, delay = 0 } = {}) {
  if (!ctx || ctx.state !== 'running' || level() === 0) return null;
  const source = ctx.createBufferSource();
  source.buffer = bufferOf(name);
  source.playbackRate.value = rate;
  const volume = ctx.createGain();
  volume.gain.value = gain;
  source.connect(volume).connect(master);
  source.start(ctx.currentTime + delay);
  return { stop: (fade = 0.15) => { volume.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); source.stop(ctx.currentTime + fade + 0.1); } };
}

// A sound that repeats until stopLoop, like the alarm. Asking for the same id twice does nothing.
export function startLoop(id, name, { gain = 0.5, fade = 0.5 } = {}) {
  if (!ctx || loops.has(id)) return;
  const source = ctx.createBufferSource();
  source.buffer = bufferOf(name);
  source.loop = true;
  const volume = ctx.createGain();
  volume.gain.value = 0;
  volume.gain.setTargetAtTime(gain, ctx.currentTime, fade / 3);
  source.connect(volume).connect(master);
  source.start();
  loops.set(id, { source, volume });
}

export function stopLoop(id, fade = 0.4) {
  const loop = loops.get(id);
  if (!loop) return;
  loops.delete(id);
  loop.volume.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
  loop.source.stop(ctx.currentTime + fade + 0.1);
}

export const stopAllLoops = () => [...loops.keys()].forEach((id) => stopLoop(id, 0.2));

// Footsteps alternate between two recordings, each a little different in pitch.
let foot = 0;
export function footstep() {
  foot += 1;
  play(foot % 2 ? 'step1' : 'step2', { gain: 0.5, rate: 0.93 + Math.random() * 0.14 });
}
