import { Server } from 'socket.io';
import { DEFAULT_DIFFICULTY, ErrorCode, EVENTS, RATE_LIMITS, socketSchemas } from '@signal-lost/shared';
import { RoomError } from '../modules/rooms/rooms.js';
import { createSessions } from '../modules/sessions/sessions.js';

export function createGateway(httpServer, { auth, rooms, store, maps, origin, limit, graceMs, matchDurationMs, lockdownMs, testSignal, iceServers }) {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 32 * 1024,
    allowRequest: (req, done) => done(null, req.headers.origin === origin),
  });
  const seen = new Map(); // userId -> Map(requestId -> promise of the first answer)
  const timers = new Map();
  const online = (userId) => io.sockets.adapter.rooms.has(`user:${userId}`);

  const out = {
    online,
    toUser: (userId, event, payload) => io.to(`user:${userId}`).emit(event, payload),
    toSocket: (socketId, event, payload) => io.to(socketId).emit(event, payload),
    // Players move from a finished match's room into the new lobby room.
    moveRoom: (userIds, oldRoomId, room) => {
      for (const userId of userIds) {
        io.in(`user:${userId}`).socketsLeave(`room:${oldRoomId}`);
        io.in(`user:${userId}`).socketsJoin(`room:${room.id}`);
      }
      publish(room);
    },
  };
  const sessions = createSessions({ store, rooms, maps, out, graceMs, matchDurationMs, lockdownMs, testSignal, iceServers });
  const busy = (user) => {
    if (sessions.has(user.id)) throw new RoomError('ALREADY_IN_MATCH', 'You are in a match. Leave it first.');
  };

  const view = (room) => ({
    roomId: room.id, code: room.code, status: room.status, hostId: room.hostId, difficulty: room.difficulty ?? DEFAULT_DIFFICULTY,
    players: room.players.map((p) => ({ ...p, connected: online(p.userId) })),
  });
  const publish = (room) => room && io.to(`room:${room.id}`).emit(EVENTS.ROOM_UPDATED, view(room));
  const enter = (userId, roomId) => io.in(`user:${userId}`).socketsJoin(`room:${roomId}`);
  const exit = (user, room) => {
    if (!room) return;
    io.in(`user:${user.id}`).socketsLeave(`room:${room.id}`);
    io.to(`room:${room.id}`).emit(EVENTS.ROOM_PLAYER_LEFT, { userId: user.id, username: user.username });
    publish(room);
  };

  io.use(async (socket, next) => {
    try {
      const { ticket } = socket.handshake.auth;
      const session = typeof ticket === 'string' ? await auth.redeem(ticket) : await auth.sessionFrom(socket.request.headers.cookie);
      if (!session) return next(new Error(ErrorCode.UNAUTHENTICATED));
      socket.data = { user: session.user, tokenHash: session.tokenHash, expiresAt: session.expiresAt };
      next();
    } catch {
      next(new Error('SERVER_ERROR'));
    }
  });

  const handlers = {
    [EVENTS.ROOM_CREATE]: async (socket, user, { preferredRole }) => {
      busy(user);
      const { room, left } = await rooms.create(user, preferredRole);
      exit(user, left);
      enter(user.id, room.id);
      socket.emit(EVENTS.ROOM_CREATED, view(room));
      publish(room);
      return view(room);
    },
    [EVENTS.ROOM_JOIN]: async (_socket, user, { code }) => {
      busy(user);
      const { room, left } = await rooms.join(user, code);
      exit(user, left);
      io.to(`room:${room.id}`).emit(EVENTS.ROOM_PLAYER_JOINED, { userId: user.id, username: user.username });
      enter(user.id, room.id);
      publish(room);
      return view(room);
    },
    [EVENTS.ROOM_LEAVE]: async (_socket, user) => {
      // Leaving during a match ends it for both players.
      if (sessions.has(user.id)) return sessions.leave(user.id).then(() => null);
      exit(user, await rooms.leave(user.id));
      return null;
    },
    [EVENTS.ROOM_SELECT_DIFFICULTY]: async (_socket, user, { difficulty }) => publish(await rooms.selectDifficulty(user.id, difficulty)) && null,
    [EVENTS.PLAYER_SELECT_ROLE]: async (_socket, user, { role }) => publish(await rooms.selectRole(user.id, role)) && null,
    [EVENTS.PLAYER_READY]: async (_socket, user, { ready }) => publish(await rooms.ready(user.id, ready)) && null,
    [EVENTS.GAME_START]: async (_socket, user) => sessions.start(user).then(() => null),
    [EVENTS.PLAYER_FLASHLIGHT]: async (_socket, user, { on }) => sessions.flashlight(user.id, on),
    [EVENTS.INTERACTION_REQUEST]: async (_socket, user, { objectId }) => sessions.interact(user.id, objectId),
    [EVENTS.INTERACTION_CANCEL]: async (_socket, user) => sessions.cancelInteraction(user.id),
    [EVENTS.DOOR_UNLOCK_REQUEST]: async (_socket, user, { doorId }) => sessions.requestUnlock(user.id, doorId),
    [EVENTS.DOOR_UNLOCK]: async (_socket, user, { doorId }) => sessions.unlock(user.id, doorId),
    [EVENTS.TERMINAL_APPROVE]: async (_socket, user, { terminalId }) => sessions.terminalApprove(user.id, terminalId),
    [EVENTS.CAMERA_REQUEST]: async (socket, user, { cameraId }) => sessions.camera(user.id, socket.id, cameraId),
    [EVENTS.SESSION_RESUME]: async (socket, user, { matchId }) => sessions.resume(user.id, socket.id, matchId),
    [EVENTS.RADIO_SEND]: async (_socket, user, { content }) => sessions.radio(user.id, content),
    [EVENTS.RADIO_ACK]: async (_socket, user, { messageId }) => sessions.radioAck(user.id, messageId),
    [EVENTS.SIGNAL_SEND]: async (_socket, user, { type }) => sessions.signal(user.id, type),
    [EVENTS.VOICE_JOIN]: async (socket, user) => sessions.voiceJoin(user.id, socket.id),
    [EVENTS.VOICE_LEAVE]: async (socket, user) => sessions.voiceLeave(user.id, socket.id),
  };
  for (const event of [EVENTS.VOICE_OFFER, EVENTS.VOICE_ANSWER, EVENTS.VOICE_ICE_CANDIDATE]) {
    handlers[event] = async (socket, user, data) => {
      const relayed = { ...data };
      delete relayed.requestId;
      return sessions.voiceRelay(user.id, socket.id, event, relayed);
    };
  }

  async function run(socket, event, payload) {
    const { user } = socket.data;
    const requestId = typeof payload?.requestId === 'string' ? payload.requestId : undefined;
    const error = (code, message) => ({ ok: false, requestId, error: { code, message } });
    if (socket.data.expiresAt < new Date()) return error(ErrorCode.UNAUTHENTICATED, 'Please sign in again.');
    const parsed = socketSchemas[event].safeParse(payload);
    if (!parsed.success) return error(ErrorCode.INVALID_PAYLOAD, 'That request was not valid.');
    const mine = seen.get(user.id) ?? new Map();
    seen.set(user.id, mine);
    const key = `${event}:${requestId}`;
    if (mine.has(key)) return mine.get(key);
    const voice = event.startsWith('voice:');
    const bucket = voice ? 'voice:signal' : 'all';
    if (!limit(`${bucket}:${user.id}`, voice ? RATE_LIMITS[bucket] : { max: 30, windowMs: 10000 }) || (RATE_LIMITS[event] && !limit(`${event}:${user.id}`, RATE_LIMITS[event]))) {
      return error(ErrorCode.RATE_LIMITED, 'Too many requests. Wait a moment.');
    }
    const answer = Promise.resolve()
      .then(() => handlers[event](socket, user, parsed.data))
      .then((data) => ({ ok: true, requestId, data: data ?? null }))
      .catch((e) => {
        if (e instanceof RoomError) return error(e.code, e.message);
        console.error(e);
        return error('SERVER_ERROR', 'Something went wrong.');
      });
    mine.set(key, answer);
    if (mine.size > 50) mine.delete(mine.keys().next().value);
    return answer;
  }

  io.on('connection', async (socket) => {
    const { user, tokenHash } = socket.data;
    socket.join([`user:${user.id}`, `session:${tokenHash}`]);
    clearTimeout(timers.get(user.id));
    sessions.reconnect(user.id);
    for (const event of Object.keys(handlers)) {
      socket.on(event, async (payload, ack) => {
        const answer = await run(socket, event, payload);
        if (typeof ack === 'function') ack(answer);
      });
    }
    // Movement has its own path: it is sent 20 times a second, has no answer and must be cheap to ignore.
    socket.on(EVENTS.PLAYER_INPUT, (payload) => {
      if (socket.data.expiresAt < new Date() || !limit(`input:${user.id}`, RATE_LIMITS[EVENTS.PLAYER_INPUT])) return;
      const parsed = socketSchemas[EVENTS.PLAYER_INPUT].safeParse(payload);
      if (parsed.success) sessions.input(user.id, socket.id, parsed.data);
    });
    socket.on('disconnect', async () => {
      if (online(user.id)) return;
      if (sessions.has(user.id)) return sessions.disconnect(user.id);
      try {
        const room = await rooms.find(user.id);
        if (!room) return;
        publish(await rooms.ready(user.id, false));
        clearTimeout(timers.get(user.id));
        timers.set(user.id, setTimeout(async () => {
          if (online(user.id)) return;
          await rooms.leave(user.id).then((left) => exit(user, left)).catch(() => {});
        }, graceMs).unref());
      } catch (e) {
        console.error(e);
      }
    });
    try {
      const room = await rooms.find(user.id);
      if (room) {
        socket.join(`room:${room.id}`);
        publish(room);
      }
    } catch (e) {
      console.error(e);
    }
  });

  return { io, sessions };
}
