// Radio, emergency signals and voice setup. Audio never passes through here.
import { randomUUID } from 'node:crypto';
import { ErrorCode, EVENTS, PlayerRole, RADIO, SIGNAL_ROLES, SignalCondition } from '@signal-lost/shared';
import { RoomError } from '../rooms/rooms.js';

export const STUN = 'stun:stun.l.google.com:19302';

export function createCommunication({ store, out, iceServers = [{ urls: STUN }] }) {
  const peerOf = (s, me) => s.players.find((p) => p !== me);
  const push = (s, entry) => {
    s.log.push(entry);
    if (s.log.length > RADIO.HISTORY) s.log.shift();
  };
  const toAll = (s, event, payload) => s.players.forEach((p) => out.toUser(p.userId, event, payload));
  const inVoice = (me, socketId) => {
    if (me.voice !== socketId) throw new RoomError('NOT_IN_VOICE', 'Join voice first.');
  };

  function leaveVoice(s, me) {
    if (!me.voice) return;
    me.voice = null;
    const peer = peerOf(s, me);
    if (peer.voice) out.toSocket(peer.voice, EVENTS.VOICE_LEAVE, {});
  }

  // A Critical signal cuts voice for both players at once.
  function dropVoice(s) {
    for (const p of s.players) {
      if (p.voice) out.toSocket(p.voice, EVENTS.VOICE_LEAVE, {});
      p.voice = null;
    }
  }

  return {
    leaveVoice,
    dropVoice,

    async radio(s, me, content) {
      const id = randomUUID();
      const sentAt = Date.now();
      await store.addRadioMessage({ id, matchId: s.matchId, senderId: me.userId, content });
      const entry = { kind: 'radio', id, senderRole: me.role, content, sentAt, status: 'SENT', released: false };
      push(s, entry);
      const release = () => {
        entry.released = true;
        toAll(s, EVENTS.RADIO_MESSAGE, { id, senderRole: me.role, content, sentAt });
      };
      const delay = RADIO.DELAY_MS[s.state.signal];
      if (delay) {
        const timer = setTimeout(() => { s.timers.delete(timer); release(); }, delay);
        s.timers.add(timer);
      } else release();
      return { messageId: id, sentAt };
    },

    // Only the recipient can confirm delivery.
    async ack(s, me, messageId) {
      const entry = s.log.find((e) => e.id === messageId);
      if (!entry?.released || entry.senderRole === me.role) throw new RoomError(ErrorCode.INVALID_PAYLOAD, 'Unknown message.');
      if (entry.status === 'DELIVERED') return;
      entry.status = 'DELIVERED';
      out.toUser(peerOf(s, me).userId, EVENTS.RADIO_STATUS, { messageId, status: 'DELIVERED' });
      await store.markRadioDelivered(messageId);
    },

    signal(s, me, type) {
      if (!SIGNAL_ROLES[me.role].includes(type)) throw new RoomError(ErrorCode.FORBIDDEN_ROLE, 'Your role cannot send that signal.');
      const position = me.role === PlayerRole.EXPLORER ? { ...s.state.explorer.position } : undefined;
      const signal = { type, senderRole: me.role, ...(position && { position }), sentAt: Date.now() };
      push(s, { kind: 'signal', ...signal });
      toAll(s, EVENTS.SIGNAL_RECEIVED, signal);
    },

    // Oldest first. A delayed message stays hidden from the recipient until it arrives.
    log: (s, role) => s.log
      .filter((e) => e.kind === 'signal' || e.released || e.senderRole === role)
      .map((e) => {
        const copy = { ...e };
        delete copy.released;
        return copy;
      }),

    async join(s, me, socketId) {
      // Fetched first, so the passwords are ready before the other browser is told to connect.
      const ice = typeof iceServers === 'function' ? await iceServers() : iceServers;
      if (s.state.signal === SignalCondition.CRITICAL) throw new RoomError('VOICE_UNAVAILABLE', 'The signal is too weak for voice.');
      leaveVoice(s, me);
      me.voice = socketId;
      const peer = peerOf(s, me);
      const info = (p) => ({ peerRole: peerOf(s, p).role, initiator: p.role === PlayerRole.EXPLORER });
      if (peer.voice) for (const p of [me, peer]) out.toSocket(p.voice, EVENTS.VOICE_PEER_READY, info(p));
      return { ...info(me), peerJoined: Boolean(peer.voice), iceServers: ice };
    },

    leave(s, me, socketId) {
      inVoice(me, socketId);
      leaveVoice(s, me);
    },

    // Offer comes from the Explorer, answer from the Operator, candidates from both.
    relay(s, me, socketId, event, data) {
      inVoice(me, socketId);
      if (s.state.signal === SignalCondition.CRITICAL) throw new RoomError('VOICE_UNAVAILABLE', 'The signal is too weak for voice.');
      const wrong = (event === EVENTS.VOICE_OFFER && me.role !== PlayerRole.EXPLORER) || (event === EVENTS.VOICE_ANSWER && me.role !== PlayerRole.OPERATOR);
      if (wrong) throw new RoomError(ErrorCode.FORBIDDEN_ROLE, 'Your role cannot send that.');
      const peer = peerOf(s, me);
      if (!peer.voice) throw new RoomError('NOT_IN_VOICE', 'The other player is not in voice.');
      out.toSocket(peer.voice, event, data);
    },
  };
}
