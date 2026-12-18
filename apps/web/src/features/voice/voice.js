// Browser side of voice. Audio goes directly between the browsers (WebRTC); the server only passes setup messages.
import { EVENTS, SignalCondition } from '@signal-lost/shared';
import { create } from 'zustand';

export const useVoice = create(() => ({ status: 'OFF', talking: false, muted: false, problem: '' }));
const set = useVoice.setState;
let socket, request, mic, peer, audio, context, ice, waiting = [], condition = SignalCondition.NORMAL;
let chain = Promise.resolve(); // setup messages are handled one at a time, in order

const then = (step) => { chain = chain.then(step).catch((e) => stopVoice(e.message || 'Voice failed.')); };
const ask = async (event, data) => {
  const answer = await request(event, data);
  if (!answer.ok) throw new Error(answer.error.message);
  return answer.data;
};

function closePeer() {
  peer?.close();
  peer = null;
  waiting = [];
  audio?.pause();
  context?.close();
  context = null;
}

export function stopVoice(problem = '') {
  if (mic && socket?.connected) request(EVENTS.VOICE_LEAVE);
  closePeer();
  mic?.getTracks().forEach((t) => t.stop());
  mic = null;
  set({ status: 'OFF', talking: false, problem });
}

// Weak signal: narrow the sound and add quiet static.
function play(stream) {
  audio = new Audio();
  audio.srcObject = stream;
  audio.muted = condition === SignalCondition.WEAK;
  audio.play().catch(() => set({ problem: 'Click the page to hear audio.' }));
  if (!audio.muted) return;
  context = new AudioContext();
  const filter = new BiquadFilterNode(context, { type: 'bandpass', frequency: 1400, Q: 1.2 });
  context.createMediaStreamSource(stream).connect(filter).connect(context.destination);
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  buffer.getChannelData(0).forEach((_, i, data) => { data[i] = Math.random() * 2 - 1; });
  const noise = new AudioBufferSourceNode(context, { buffer, loop: true });
  noise.connect(new GainNode(context, { gain: 0.015 })).connect(context.destination);
  noise.start();
}

export function setSignal(signal) {
  if (!signal || signal === condition) return;
  condition = signal;
  if (signal === SignalCondition.CRITICAL && mic) stopVoice('Signal critical: voice is off.');
  else if (peer && audio?.srcObject) {
    const stream = audio.srcObject;
    audio.pause();
    context?.close();
    context = null;
    play(stream);
  }
}

function connect(initiator) {
  closePeer();
  peer = new RTCPeerConnection({ iceServers: ice });
  mic.getTracks().forEach((t) => peer.addTrack(t, mic));
  peer.onicecandidate = ({ candidate }) => candidate && request(EVENTS.VOICE_ICE_CANDIDATE, { candidate: candidate.toJSON() });
  peer.ontrack = ({ streams }) => play(streams[0]);
  const current = peer;
  peer.onconnectionstatechange = () => {
    if (current.connectionState === 'connected') set({ status: 'CONNECTED', problem: '' });
    if (current.connectionState === 'failed') set({ status: 'FAILED', problem: 'Could not connect. This network may need TURN.' });
  };
  if (initiator) then(async () => {
    await peer.setLocalDescription();
    await ask(EVENTS.VOICE_OFFER, { sdp: peer.localDescription.sdp });
  });
}

async function received(type, sdp) {
  if (!peer) return;
  await peer.setRemoteDescription({ type, sdp });
  for (const candidate of waiting.splice(0)) await peer.addIceCandidate(candidate);
  if (type === 'offer') {
    await peer.setLocalDescription();
    await ask(EVENTS.VOICE_ANSWER, { sdp: peer.localDescription.sdp });
  }
}

export function attachVoice(nextSocket, nextRequest) {
  socket = nextSocket;
  request = nextRequest;
  socket.on(EVENTS.VOICE_PEER_READY, ({ initiator }) => then(() => mic && connect(initiator)));
  socket.on(EVENTS.VOICE_OFFER, ({ sdp }) => then(() => received('offer', sdp)));
  socket.on(EVENTS.VOICE_ANSWER, ({ sdp }) => then(() => received('answer', sdp)));
  socket.on(EVENTS.VOICE_ICE_CANDIDATE, ({ candidate }) => then(async () => {
    if (peer?.remoteDescription) await peer.addIceCandidate(candidate);
    else waiting.push(candidate);
  }));
  socket.on(EVENTS.VOICE_LEAVE, () => then(() => { closePeer(); if (mic) set({ status: 'WAITING' }); }));
  socket.on('disconnect', () => stopVoice());
}

export function joinVoice() {
  set({ status: 'JOINING', problem: '' });
  then(async () => {
    if (!navigator.mediaDevices) throw new Error('The microphone needs localhost or HTTPS.');
    mic = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => { throw new Error('Microphone blocked. Allow it in the browser.'); });
    mic.getAudioTracks()[0].enabled = false;
    ice = (await ask(EVENTS.VOICE_JOIN)).iceServers;
    set({ status: 'WAITING' });
  });
}

const apply = () => {
  const { talking, muted } = useVoice.getState();
  if (mic) mic.getAudioTracks()[0].enabled = talking && !muted;
};
export function talk(talking) { set({ talking }); apply(); }
export function toggleMute() { set((s) => ({ muted: !s.muted })); apply(); }
