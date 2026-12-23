import { DEFAULT_DIFFICULTY, DIFFICULTY, ErrorCode, EVENTS, GAME, InteractionResult, MatchEventType, MatchOutcome, OBJECTIVES, ObjectiveKey, ObjectiveStatus, PlayerRole, SignalCondition } from '@signal-lost/shared';
import { MissionPhase, missionOutcome, moveTo, objectiveList, scoreMission } from '@signal-lost/game-core';
import { createLoop } from '../../game/engine/loop.js';
import { advance } from '../../game/engine/simulate.js';
import { missionFor } from '../../game/missions/index.js';
import { cameraFeed } from '../../game/systems/cameras.js';
import { requestUnlock, unlock } from '../../game/systems/doors.js';
import { interact } from '../../game/systems/interactions.js';
import { approveTerminal, cancelHold, tickMission } from '../../game/systems/mission.js';
import { createMatchState, explorerPayload, facilityPayload, operatorPayload, restoredPayload } from '../../game/state/match-state.js';
import { createCommunication } from '../communication/communication.js';
import { RoomError } from '../rooms/rooms.js';

export const FACILITY_ID = 'forgotten-laboratory';
const TICK_MS = 1000 / GAME.TICK_RATE;
const MAX_QUEUE = 8; // inputs waiting for their turn; more than this are dropped

// Owns every running match: the state, the input queues, the tick loop and the disconnect rules.
// `out` is how it talks to players: { online, toUser, toSocket }.
export function createSessions({ store, rooms, maps, out, graceMs = GAME.RECONNECT_GRACE_MS, matchDurationMs, lockdownMs, loopOptions = {}, testSignal, iceServers }) {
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
        const reason = applyEvents(session, tickMission(session.map, session.config, session.state)) ?? (remainingMs(session) <= 0 ? 'TIME_UP' : null);
        if (reason) {
          finish(session, reason).catch((e) => console.error(e));
          continue;
        }
        tellTimer(session, false);
        if (processed || moved || session.dirty || session.batteryChanged) publish(session, moved || session.dirty);
        if (moved || session.dirty) sendFeed(session);
        session.dirty = false;
        session.batteryChanged = false;
      } catch (e) {
        console.error(e);
      }
    }
    stats.ticks += 1;
    stats.lastTickMs = performance.now() - started;
    stats.maxTickMs = Math.max(stats.maxTickMs, stats.lastTickMs);
  }

  const remainingMs = (session) => Math.max(0, session.durationMs - session.elapsedMs);
  const toPlayers = (session, event, payload) => {
    for (const p of session.players) if (p.connected) out.toUser(p.userId, event, payload);
  };

  // The countdown goes out once per second, and at once when the match pauses or continues.
  function tellTimer(session, force) {
    const second = Math.ceil(remainingMs(session) / 1000);
    if (!force && second === session.lastSecond) return;
    session.lastSecond = second;
    toPlayers(session, EVENTS.MISSION_TIMER, { remainingMs: Math.round(remainingMs(session)), paused: session.status !== 'RUNNING', lockdownMs: lockdownOf(session) });
  }

  // Time left to restart the generator, or null when there is no lockdown running.
  const lockdownOf = (session) => (session.state.mission.lockdownMs === null ? null : Math.round(session.state.mission.lockdownMs));

  function tellFacility(session) {
    const operator = operatorOf(session);
    if (operator.connected) out.toUser(operator.userId, EVENTS.FACILITY_UPDATED, facilityPayload(session.map, session.state));
  }

  // Turns what the mission rules did into messages and saved events. Returns the reason the mission ended, if it did.
  function applyEvents(session, events) {
    let reason = null;
    const explorer = explorerOf(session);
    const toExplorer = (payload) => explorer.connected && out.toUser(explorer.userId, EVENTS.INTERACTION_RESULT, payload);
    for (const event of events) {
      switch (event.type) {
        case 'OBJECTIVE': {
          // key and status, and done and total for counted objectives
          toPlayers(session, EVENTS.OBJECTIVE_UPDATED, { key: event.key, status: event.status, ...(event.total === undefined ? {} : { done: event.done, total: event.total }) });
          break;
        }
        case 'TERMINAL_REQUEST': {
          const operator = operatorOf(session);
          if (operator.connected) out.toUser(operator.userId, EVENTS.TERMINAL_REQUEST, { terminalId: event.objectId, name: event.name });
          break;
        }
        case 'TERMINAL_APPROVED':
          toExplorer({ objectId: event.objectId, result: InteractionResult.APPROVED });
          record(session, MatchEventType.TERMINAL_APPROVED, operatorOf(session).userId, { terminalId: event.objectId });
          break;
        case 'COLLECTED':
          toExplorer({ objectId: event.objectId, result: InteractionResult.COLLECTED });
          break;
        case 'TERMINAL_DOWNLOADED':
          record(session, MatchEventType.TERMINAL_DOWNLOADED, explorer.userId, { terminalId: event.objectId, remainingMs: Math.round(remainingMs(session)) });
          break;
        case 'POWER':
          toPlayers(session, EVENTS.FACILITY_ALARM, { active: !event.power });
          tellFacility(session);
          session.dirty = true;
          record(session, event.power ? MatchEventType.POWER_RESTORED : MatchEventType.POWER_FAILED, explorer.userId, { remainingMs: Math.round(remainingMs(session)) });
          break;
        case 'HOLD':
          toExplorer({ objectId: event.objectId, result: InteractionResult.STARTED, progress: event.progress });
          break;
        case 'HOLD_CANCELLED':
          toExplorer({ objectId: event.objectId, result: InteractionResult.CANCELLED });
          break;
        case 'RESTORED':
          toExplorer({ objectId: event.objectId, result: InteractionResult.RESTORED, progress: 1 });
          break;
        case 'ITEM':
          session.dirty = true;
          record(session, MatchEventType.ITEM_COLLECTED, explorer.userId, { objectId: event.objectId });
          break;
        case 'BATTERY':
          session.batteryChanged = true;
          break;
        case 'DAMAGE':
          session.dirty = true;
          break;
        case 'SIGNAL':
          session.dirty = true;
          if (event.condition === SignalCondition.CRITICAL) comms.dropVoice(session);
          break;
        case 'FINISH':
          reason = event.reason;
          break;
        default:
      }
    }
    return reason;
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
    // Nobody keeps a half-finished hold while the match is paused.
    const events = [];
    cancelHold(session.state, events);
    applyEvents(session, events);
    tellTimer(session, true);
    clearTimeout(player.timer);
    player.timer = setTimeout(() => abandon(session, 'TIMEOUT', player.userId), graceMs);
    player.timer.unref?.();
  }

  // After a refresh or reconnect the player gets the mission as it stands now: objectives, timer, alarm, power.
  function sendMission(session, player, socketId) {
    for (const objective of objectiveList(session.state.mission)) out.toSocket(socketId, EVENTS.OBJECTIVE_UPDATED, objective);
    out.toSocket(socketId, EVENTS.MISSION_TIMER, { remainingMs: Math.round(remainingMs(session)), paused: session.status !== 'RUNNING', lockdownMs: lockdownOf(session) });
    out.toSocket(socketId, EVENTS.FACILITY_ALARM, { active: session.state.facility.alarm });
    if (player.role === PlayerRole.OPERATOR) {
      out.toSocket(socketId, EVENTS.FACILITY_UPDATED, facilityPayload(session.map, session.state));
      // Requests the Operator has not answered yet come back too.
      for (const [terminalId, status] of Object.entries(session.state.terminals)) {
        if (status !== 'REQUESTED') continue;
        const terminal = session.map.objects.find((o) => o.id === terminalId);
        const room = session.map.rooms.find((r) => terminal.x >= r.x && terminal.x < r.x + r.w && terminal.y >= r.y && terminal.y < r.y + r.h);
        out.toSocket(socketId, EVENTS.TERMINAL_REQUEST, { terminalId, name: `${room?.name ?? 'Facility'} terminal` });
      }
    }
  }

  // Takes a match out of the running list, whatever way it ended.
  function release(session) {
    session.ended = true;
    byMatch.delete(session.matchId);
    session.timers.forEach(clearTimeout);
    for (const p of session.players) {
      clearTimeout(p.timer);
      if (byUser.get(p.userId) === session) byUser.delete(p.userId);
    }
    if (byMatch.size === 0) loop.stop();
  }

  async function abandon(session, reason, actorId) {
    if (session.ended) return;
    release(session);
    try {
      await record(session, MatchEventType.MATCH_ABANDONED, actorId, { reason });
      await store.endMatch(session.matchId, { status: 'ABANDONED' });
    } catch (e) {
      console.error(e);
    }
    const { breakdown } = scoreMission({ generator: false, terminals: 0, samples: 0, escaped: false, remainingMs: 0, health: session.state.explorer.health });
    const ended = {
      outcome: MatchOutcome.ABANDONED, reason: 'ABANDONED', score: 0, durationMs: Math.round(session.elapsedMs),
      objectives: objectiveList(session.state.mission), health: session.state.explorer.health, breakdown, difficulty: session.difficulty,
    };
    for (const p of session.players) out.toUser(p.userId, EVENTS.GAME_ENDED, ended);
    announce(session);
  }

  // The mission is over: extraction, time up, lockdown or the Explorer went down. Score it, save it, tell both players,
  // then put both players back in a fresh lobby so they can play again or leave.
  async function finish(session, reason) {
    if (session.ended) return;
    release(session);
    const { state } = session;
    const escaped = reason === 'EXTRACTED';
    if (!escaped) moveTo(state.mission, MissionPhase.FAILED);
    const { counts } = state.mission;
    const done = (key) => state.mission.objectives[key] === ObjectiveStatus.COMPLETED;
    const samples = counts[ObjectiveKey.RESEARCH_DATA];
    const logs = counts[ObjectiveKey.TERMINALS];
    const outcome = missionOutcome({ escaped, samples: samples.done, totalSamples: samples.total });
    const { score, breakdown } = scoreMission({
      generator: done(ObjectiveKey.GENERATOR), terminals: logs.done, samples: samples.done,
      escaped, remainingMs: remainingMs(session), health: state.explorer.health,
      multiplier: DIFFICULTY[session.difficulty].scoreMultiplier,
    });
    // An objective that was not completed is failed, including the optional one and a half-finished count.
    const objectives = objectiveList(state.mission).map((o) => ({ ...o, status: o.status === ObjectiveStatus.COMPLETED ? o.status : ObjectiveStatus.FAILED }));
    const ended = { outcome, reason, score, durationMs: Math.round(session.elapsedMs), objectives, health: state.explorer.health, breakdown, difficulty: session.difficulty };
    try {
      await store.finishMatch(session.matchId, {
        status: outcome === MatchOutcome.FAILURE ? 'FAILED' : 'COMPLETED',
        facilityId: session.map.id,
        result: { outcome, score, duration: ended.durationMs },
        objectives: OBJECTIVES.map((o) => ({ ...o, status: objectives.find((x) => x.key === o.key).status, completedAt: state.mission.completedAt?.[o.key] ?? null })),
      });
      await record(session, MatchEventType.MISSION_ENDED, null, ended);
    } catch (e) {
      console.error(e);
    }
    for (const p of session.players) out.toUser(p.userId, EVENTS.GAME_ENDED, ended);
    announce(session);
    // The next lobby: the same two players and roles, nobody ready, a new room code.
    try {
      out.moveRoom(session.players.map((p) => p.userId), session.roomId, await rooms.reopen(session.roomId));
    } catch (e) {
      console.error(e);
    }
  }

  return {
    has: (userId) => byUser.has(userId),
    stats: () => ({ ...stats, matches: byMatch.size }),

    // Called once when the server starts: matches that were running when it stopped cannot continue.
    recover: () => store.abandonOrphans(),

    async start(user) {
      const facility = maps[FACILITY_ID];
      const { room, matchId } = await rooms.start(user.id, { id: facility.id, name: facility.name, version: facility.version });
      const level = DIFFICULTY[room.difficulty] ?? DIFFICULTY[DEFAULT_DIFFICULTY];
      const durationMs = matchDurationMs ?? level.matchMs; // an explicit duration is for tests
      const session = {
        difficulty: room.difficulty ?? DEFAULT_DIFFICULTY,
        matchId,
        roomId: room.id,
        code: room.code,
        hostId: room.hostId,
        map: facility,
        state: createMatchState(facility),
        status: 'RUNNING',
        log: [],
        timers: new Set(),
        config: { ...missionFor(facility.id), lockdownMs: lockdownMs || level.lockdownMs }, // lockdownMs: a short one for tests
        durationMs,
        lastSecond: Math.ceil(durationMs / 1000),
        elapsedMs: 0,
        dirty: false,
        batteryChanged: false,
        ended: false,
        players: room.players.map((p) => ({
          userId: p.userId, username: p.username, role: p.role,
          connected: true, socketId: null, queue: [], lastSeq: 0, timer: null, watching: null, voice: null,
        })),
      };
      if (testSignal) {
        session.state.signal = testSignal;
        session.state.signalPinned = testSignal;
      }
      byMatch.set(matchId, session);
      for (const p of session.players) byUser.set(p.userId, session);
      for (const p of session.players) if (!out.online(p.userId)) markOffline(session, p);
      loop.start();
      for (const p of session.players) out.toUser(p.userId, EVENTS.GAME_STARTED, { matchId, role: p.role, difficulty: session.difficulty });
      announce(session);
      record(session, MatchEventType.MATCH_STARTED, user.id, { facility: facility.id, version: facility.version });
    },

    // A socket of this player connected (first visit, refresh or network drop).
    reconnect(userId) {
      const session = byUser.get(userId);
      if (!session) return;
      const player = playerOf(session, userId);
      if (!player.connected) record(session, MatchEventType.PLAYER_RECONNECTED, userId);
      clearTimeout(player.timer);
      player.timer = null;
      player.connected = true;
      if (session.status === 'PAUSED' && session.players.every((p) => p.connected)) session.status = 'RUNNING';
      announce(session);
      tellTimer(session, true);
      out.toUser(userId, EVENTS.GAME_STARTED, { matchId: session.matchId, role: player.role, difficulty: session.difficulty });
    },

    // The player's last socket closed. The match pauses and they get a grace period to return.
    disconnect(userId) {
      const session = byUser.get(userId);
      const player = session && playerOf(session, userId);
      if (!player?.connected) return;
      markOffline(session, player);
      record(session, MatchEventType.PLAYER_DISCONNECTED, userId);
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
      sendMission(session, player, socketId);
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
      const { result, doorId, events } = interact(session.map, session.state, objectId);
      out.toUser(userId, EVENTS.INTERACTION_RESULT, result);
      if (doorId) doorChanged(session, doorId);
      const reason = applyEvents(session, events);
      return reason ? finish(session, reason) : undefined;
    },

    // The Explorer let go of E.
    cancelInteraction(userId) {
      const session = acting(userId, PlayerRole.EXPLORER);
      const events = [];
      cancelHold(session.state, events);
      applyEvents(session, events);
    },

    // The Operator approves a terminal request. The Explorer is told and can hold E to download.
    terminalApprove(userId, terminalId) {
      const session = acting(userId, PlayerRole.OPERATOR);
      applyEvents(session, approveTerminal(session.state, terminalId));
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
      record(session, MatchEventType.DOOR_UNLOCKED, userId, { doorId });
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
