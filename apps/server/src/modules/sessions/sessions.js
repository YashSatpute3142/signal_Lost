import { ErrorCode, EVENTS, GAME, PlayerRole } from '@signal-lost/shared';
import { createLoop } from '../../game/engine/loop.js';
import { advance } from '../../game/engine/simulate.js';
import { cameraFeed } from '../../game/systems/cameras.js';
import { interact, requestUnlock, unlock } from '../../game/systems/doors.js';
import { createMatchState, explorerPayload, facilityPayload, operatorPayload, restoredPayload } from '../../game/state/match-state.js';
import { createCommunication } from '../communication/communication.js';
import { RoomError } from '../rooms/rooms.js';

export const FACILITY_ID = 'forgotten-laboratory';
const TICK_MS = 1000 / GAME.TICK_RATE;
const MAX_QUEUE = 8; // inputs waiting for their turn; more than this are dropped

// Owns every running match: the state, the input queues, the tick loop and the disconnect rules.
// `out` is how it talks to players: { online, toUser, toSocket }.
export function createSessions({ store, rooms, maps, out, graceMs = GAME.RECONNECT_GRACE_MS, loopOptions = {}, testSignal, iceServers }) {
  const comms = createCommunication({ store, out, iceServers });
  const byMatch = new Map();
  const byUser = new Map();
  const stats = { ticks: 0, lastTickMs: 0, maxTickMs: 0 };
  const loop = createLoop({ tickMs: TICK_MS, onTick, ...loopOptions });

  const playerOf = (session, userId) => session.players.find((p) => p.userId === userId);
  const explorerOf = (session) => session.players.find((p) => p.role === PlayerRole.EXPLORER);
  const record = (session, eventType, actorId, payload = {}) =>
    store.addMatchEvent(session.matchId, { eventType, actorId, payload }).catch((e) => console.error(e));

  // Same shape as the lobby's room:updated, so the client already understands it.
  const roomView = (session) => ({
    roomId: session.roomId,
    code: session.code,
    status: session.ended ? 'COMPLETED' : 'STARTED',
    hostId: session.hostId,
    players: session.players.map((p) => ({ userId: p.userId, username: p.username, role: p.role, ready: true, connected: p.connected })),
  });
  const announce = (session) => {
    for (const p of session.players) out.toUser(p.userId, EVENTS.ROOM_UPDATED, roomView(session));
  };

  function onTick() {
    const started = performance.now();
    for (const session of byMatch.values()) {
      if (session.status !== 'RUNNING') continue;
      try {
        session.elapsedMs += TICK_MS;
        const explorer = explorerOf(session);
        const { processed, moved } = advance(session.map, session.state, explorer.queue.shift());
        if (processed || moved || session.dirty) publish(session, moved || session.dirty);
        if (moved || session.dirty) sendFeed(session);
        session.dirty = false;
      } catch (e) {
        console.error(e);
      }
    }
    stats.ticks += 1;
    stats.lastTickMs = performance.now() - started;
    stats.maxTickMs = Math.max(stats.maxTickMs, stats.lastTickMs);
  }

  // The Explorer needs every processed input (to line up their prediction). The Operator only needs changes.
  function publish(session, operatorToo) {
    for (const p of session.players) {
      if (!p.connected) continue;
      if (p.role === PlayerRole.EXPLORER) out.toUser(p.userId, EVENTS.PLAYER_STATE, explorerPayload(session.map, session.state));
      else if (operatorToo) out.toUser(p.userId, EVENTS.PLAYER_STATE, operatorPayload(session.map, session.state));
    }
  }

  const operatorOf = (session) => session.players.find((p) => p.role === PlayerRole.OPERATOR);

  // The camera the Operator is watching is refreshed whenever something changed.
  function sendFeed(session) {
    const operator = operatorOf(session);
    if (operator.connected && operator.watching) out.toSocket(operator.socketId, EVENTS.CAMERA_FEED, cameraFeed(session.map, session.state, operator.watching));
  }

  // The running match of this user, but only if they have the role the action needs.
  function acting(userId, role) {
    const session = byUser.get(userId);
    if (!session || session.status !== 'RUNNING') throw new RoomError(ErrorCode.MATCH_NOT_RUNNING, 'The match is not running.');
    if (playerOf(session, userId).role !== role) throw new RoomError(ErrorCode.FORBIDDEN_ROLE, 'Your role cannot do that.');
    return session;
  }

  // The running match and this player, whatever their role.
  function running(userId) {
    const session = byUser.get(userId);
    if (!session || session.status !== 'RUNNING') throw new RoomError(ErrorCode.MATCH_NOT_RUNNING, 'The match is not running.');
    return [session, playerOf(session, userId)];
  }

  // Tells the Operator about a door, and the Explorer only if they can see it right now.
  function doorChanged(session, doorId) {
    const update = { doorId, state: session.state.doorStates[doorId] };
    const operator = operatorOf(session);
    if (operator.connected) {
      out.toUser(operator.userId, EVENTS.DOOR_UPDATED, update);
      out.toUser(operator.userId, EVENTS.FACILITY_UPDATED, facilityPayload(session.map, session.state));
    }
    const explorer = explorerOf(session);
    if (explorerPayload(session.map, session.state).visibleObjects.some((o) => o.id === doorId)) out.toUser(explorer.userId, EVENTS.DOOR_UPDATED, update);
    session.dirty = true;
  }

  function markOffline(session, player) {
    comms.leaveVoice(session, player);
    player.watching = null;
    player.connected = false;
    player.socketId = null;
    player.queue.length = 0;
    if (session.status === 'RUNNING') session.status = 'PAUSED';
    clearTimeout(player.timer);
    player.timer = setTimeout(() => abandon(session, 'TIMEOUT', player.userId), graceMs);
    player.timer.unref?.();
  }

  async function abandon(session, reason, actorId) {
    if (session.ended) return;
    session.ended = true;
    byMatch.delete(session.matchId);
    session.timers.forEach(clearTimeout);
    for (const p of session.players) {
      clearTimeout(p.timer);
      if (byUser.get(p.userId) === session) byUser.delete(p.userId);
    }
    if (byMatch.size === 0) loop.stop();
    try {
      await record(session, 'MATCH_ABANDONED', actorId, { reason });
      await store.endMatch(session.matchId, { status: 'ABANDONED' });
    } catch (e) {
      console.error(e);
    }
    const ended = { outcome: 'ABANDONED', score: 0, durationMs: Math.round(session.elapsedMs), objectives: [], health: session.state.explorer.health };
    for (const p of session.players) out.toUser(p.userId, EVENTS.GAME_ENDED, ended);
    announce(session);
  }

  return {
    has: (userId) => byUser.has(userId),
    stats: () => ({ ...stats, matches: byMatch.size }),

    // Called once when the server starts: matches that were running when it stopped cannot continue.
    recover: () => store.abandonOrphans(),

    async start(user) {
      const facility = maps[FACILITY_ID];
      const { room, matchId } = await rooms.start(user.id, { id: facility.id, name: facility.name, version: facility.version });
      const session = {
        matchId,
        roomId: room.id,
        code: room.code,
        hostId: room.hostId,
        map: facility,
        state: createMatchState(facility),
        status: 'RUNNING',
        log: [],
        timers: new Set(),
        elapsedMs: 0,
        dirty: false,
        ended: false,
        players: room.players.map((p) => ({
          userId: p.userId, username: p.username, role: p.role,
          connected: true, socketId: null, queue: [], lastSeq: 0, timer: null, watching: null, voice: null,
        })),
      };
      if (testSignal) session.state.signal = testSignal;
      byMatch.set(matchId, session);
      for (const p of session.players) byUser.set(p.userId, session);
      for (const p of session.players) if (!out.online(p.userId)) markOffline(session, p);
      loop.start();
      for (const p of session.players) out.toUser(p.userId, EVENTS.GAME_STARTED, { matchId, role: p.role });
      announce(session);
      record(session, 'MATCH_STARTED', user.id, { facility: facility.id, version: facility.version });
    },

    // A socket of this player connected (first visit, refresh or network drop).
    reconnect(userId) {
      const session = byUser.get(userId);
      if (!session) return;
      const player = playerOf(session, userId);
      if (!player.connected) record(session, 'PLAYER_RECONNECTED', userId);
      clearTimeout(player.timer);
      player.timer = null;
      player.connected = true;
      if (session.status === 'PAUSED' && session.players.every((p) => p.connected)) session.status = 'RUNNING';
      announce(session);
      out.toUser(userId, EVENTS.GAME_STARTED, { matchId: session.matchId, role: player.role });
    },

    // The player's last socket closed. The match pauses and they get a grace period to return.
    disconnect(userId) {
      const session = byUser.get(userId);
      const player = session && playerOf(session, userId);
      if (!player?.connected) return;
      markOffline(session, player);
      record(session, 'PLAYER_DISCONNECTED', userId);
      announce(session);
    },

    // The client asks for a full snapshot. This also makes this socket the one whose inputs count.
    resume(userId, socketId, matchId) {
      const session = byUser.get(userId);
      if (!session || session.matchId !== matchId) throw new RoomError(ErrorCode.MATCH_NOT_RUNNING, 'That match is not running.');
      const player = playerOf(session, userId);
      player.socketId = socketId;
      player.watching = null;
      player.queue.length = 0;
      player.lastSeq = session.state.explorer.sequence;
      out.toSocket(socketId, EVENTS.SESSION_RESTORED, {
        ...restoredPayload(player.role, session.matchId, session.map, session.state),
        radioLog: comms.log(session, player.role),
      });
    },

    // Called for every player:input. Never throws: bad input is simply ignored.
    input(userId, socketId, { sequence, direction, sprint }) {
      const session = byUser.get(userId);
      const player = session && playerOf(session, userId);
      if (!player || session.status !== 'RUNNING' || player.role !== PlayerRole.EXPLORER || player.socketId !== socketId) return false;
      if (sequence <= player.lastSeq) return false; // old or repeated
      player.lastSeq = sequence;
      if (direction.x === 0 && direction.y === 0) return true; // standing still needs no tick
      if (player.queue.length >= MAX_QUEUE) return false;
      player.queue.push({ sequence, direction, sprint });
      return true;
    },

    flashlight(userId, on) {
      const session = byUser.get(userId);
      if (!session || session.status !== 'RUNNING') throw new RoomError(ErrorCode.MATCH_NOT_RUNNING, 'The match is not running.');
      if (playerOf(session, userId).role !== PlayerRole.EXPLORER) throw new RoomError(ErrorCode.FORBIDDEN_ROLE, 'Only the Explorer has a flashlight.');
      const explorer = session.state.explorer;
      const next = on && explorer.battery > 0;
      if (explorer.flashlight === next) return;
      explorer.flashlight = next;
      session.dirty = true;
    },

    interact(userId, objectId) {
      const session = acting(userId, PlayerRole.EXPLORER);
      const { doorId, ...result } = interact(session.map, session.state, objectId);
      out.toUser(userId, EVENTS.INTERACTION_RESULT, result);
      if (doorId) doorChanged(session, doorId);
      else if (result.result === 'PICKED_UP') {
        session.dirty = true;
        record(session, 'ITEM_COLLECTED', userId, { objectId });
      }
    },

    requestUnlock(userId, doorId) {
      const session = acting(userId, PlayerRole.EXPLORER);
      requestUnlock(session.map, session.state, doorId);
      out.toUser(operatorOf(session).userId, EVENTS.DOOR_UNLOCK_REQUEST, { doorId });
    },

    unlock(userId, doorId) {
      const session = acting(userId, PlayerRole.OPERATOR);
      if (!unlock(session.map, session.state, doorId)) return;
      doorChanged(session, doorId);
      record(session, 'DOOR_UNLOCKED', userId, { doorId });
    },

    camera(userId, socketId, cameraId) {
      const session = acting(userId, PlayerRole.OPERATOR);
      const feed = cameraFeed(session.map, session.state, cameraId);
      const operator = operatorOf(session);
      operator.socketId = socketId;
      operator.watching = cameraId;
      out.toSocket(socketId, EVENTS.CAMERA_FEED, feed);
    },

    radio: (userId, content) => comms.radio(...running(userId), content),
    radioAck: (userId, messageId) => comms.ack(...running(userId), messageId),
    signal: (userId, type) => comms.signal(...running(userId), type),
    voiceJoin: (userId, socketId) => comms.join(...running(userId), socketId),
    voiceLeave: (userId, socketId) => comms.leave(...running(userId), socketId),
    voiceRelay: (userId, socketId, event, data) => comms.relay(...running(userId), socketId, event, data),

    async leave(userId) {
      const session = byUser.get(userId);
      if (!session) throw new RoomError(ErrorCode.ROOM_NOT_FOUND, 'You are not in a match.');
      await abandon(session, 'LEFT', userId);
    },

    shutdown() {
      loop.stop();
      for (const session of byMatch.values()) {
        session.players.forEach((p) => clearTimeout(p.timer));
        session.timers.forEach(clearTimeout);
      }
      byMatch.clear();
      byUser.clear();
    },
  };
}
