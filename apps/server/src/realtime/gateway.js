import { Server } from 'socket.io';
import { ErrorCode, EVENTS, RATE_LIMITS, socketSchemas } from '@signal-lost/shared';
import { RoomError } from '../modules/rooms/rooms.js';

export function createGateway(httpServer, { auth, rooms, origin, limit, graceMs }) {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 32 * 1024,
    allowRequest: (req, done) => done(null, req.headers.origin === origin),
  });
  const seen = new Map(); // userId -> Map(requestId -> promise of the first answer)
  const timers = new Map();
  const online = (userId) => io.sockets.adapter.rooms.has(`user:${userId}`);

  const view = (room) => ({
    roomId: room.id, code: room.code, status: room.status, hostId: room.hostId,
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
      const session = await auth.sessionFrom(socket.request.headers.cookie);
      if (!session) return next(new Error(ErrorCode.UNAUTHENTICATED));
      socket.data = { user: session.user, tokenHash: session.tokenHash, expiresAt: session.expiresAt };
      next();
    } catch {
      next(new Error('SERVER_ERROR'));
    }
  });

  const handlers = {
    [EVENTS.ROOM_CREATE]: async (socket, user, { preferredRole }) => {
      const { room, left } = await rooms.create(user, preferredRole);
      exit(user, left);
      enter(user.id, room.id);
      socket.emit(EVENTS.ROOM_CREATED, view(room));
      publish(room);
      return view(room);
    },
    [EVENTS.ROOM_JOIN]: async (_socket, user, { code }) => {
      const { room, left } = await rooms.join(user, code);
      exit(user, left);
      io.to(`room:${room.id}`).emit(EVENTS.ROOM_PLAYER_JOINED, { userId: user.id, username: user.username });
      enter(user.id, room.id);
      publish(room);
      return view(room);
    },
    [EVENTS.ROOM_LEAVE]: async (_socket, user) => {
      exit(user, await rooms.leave(user.id));
      return null;
    },
    [EVENTS.PLAYER_SELECT_ROLE]: async (_socket, user, { role }) => publish(await rooms.selectRole(user.id, role)) && null,
    [EVENTS.PLAYER_READY]: async (_socket, user, { ready }) => publish(await rooms.ready(user.id, ready)) && null,
  };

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
    if (!limit(`all:${user.id}`, { max: 30, windowMs: 10000 }) || (RATE_LIMITS[event] && !limit(`${event}:${user.id}`, RATE_LIMITS[event]))) {
      return error(ErrorCode.RATE_LIMITED, 'Too many requests. Wait a moment.');
    }
    const answer = handlers[event](socket, user, parsed.data)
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
    for (const event of Object.keys(handlers)) {
      socket.on(event, async (payload, ack) => {
        const answer = await run(socket, event, payload);
        if (typeof ack === 'function') ack(answer);
      });
    }
    socket.on('disconnect', async () => {
      if (online(user.id)) return;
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

  return io;
}
