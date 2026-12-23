// Which game happening makes which sound. Called from the socket code, so every screen gets the same sounds.
import { play, startLoop, stopAllLoops, stopLoop } from './engine.js';

const named = (id, ...words) => words.some((w) => String(id).toLowerCase().includes(w));

let holdSound = null; // the engine spinning up while E is held at the generator
const stopHold = () => { holdSound?.stop(0.2); holdSound = null; };

export function soundForInteraction({ result, objectId }) {
  switch (result) {
    case 'OPEN': return play('doorOpen', { gain: 0.8 });
    case 'CLOSED': return play('doorClose', { gain: 0.8 });
    case 'LOCKED': return play('doorLocked', { gain: 0.7 });
    case 'PICKED_UP': return play(named(objectId, 'battery') ? 'batteryPickup' : 'cardPickup', { gain: 0.8 });
    case 'COLLECTED': return play(named(objectId, 'terminal') ? 'terminalDone' : 'sampleCollected', { gain: 0.8 });
    case 'REQUESTED': return play('terminalChirp', { gain: 0.5 });
    case 'APPROVED': return play('terminalDone', { gain: 0.5 });
    case 'STARTED':
      if (named(objectId, 'generator')) holdSound = play('generatorStart', { gain: 0.8 });
      else play('terminalChirp', { gain: 0.5 });
      return undefined;
    case 'CANCELLED': return stopHold();
    case 'RESTORED':
      stopHold();
      play('powerRestore', { gain: 0.9 });
      return startLoop('generator', 'generatorLoop', { gain: 0.1, fade: 3 }); // the power is on: a low engine hum for the rest of the match
    case 'EXTRACTED': return play('doorOpen', { gain: 0.6 });
    default: return undefined;
  }
}

export function soundForAlarm(active) {
  if (active) {
    play('powerFail', { gain: 0.9 });
    startLoop('alarm', 'alarmLoop', { gain: 0.32, fade: 0.3 });
  } else {
    stopLoop('alarm', 0.4);
  }
}

export const soundForRadio = () => play('radioIn', { gain: 0.7 });
export const soundForRadioSent = () => play('radioSend', { gain: 0.6 });
export const soundForSignal = () => play('radioIn', { gain: 0.5, rate: 1.15 });
export const soundForHurt = () => play('hurt', { gain: 0.9 });
export const soundForLight = (on) => play(on ? 'flashlightOn' : 'flashlightOff', { gain: 0.6 });

export function startMatchSound() {
  startLoop('ambience', 'ambience', { gain: 0.45, fade: 2 });
}

export function soundForEnd({ outcome }) {
  stopHold();
  stopAllLoops();
  play(outcome === 'FAILURE' || outcome === 'ABANDONED' ? 'defeat' : 'victory', { gain: 0.85 });
}
