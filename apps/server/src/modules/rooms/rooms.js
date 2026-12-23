import { randomInt } from 'node:crypto';
import { ErrorCode, PlayerRole } from '@signal-lost/shared';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TTL = 2 * 60 * 60 * 1000;
const OPEN = ['WAITING_FOR_PLAYERS', 'FULL', 'READY'];
const other = (role) => (role === PlayerRole.EXPLORER ? PlayerRole.OPERATOR : PlayerRole.EXPLORER);
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const expiry = () => new Date(Date.now() + TTL);

export class RoomError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function settle(room) {
  const [a, b] = room.players;
  room.status = !a ? 'CLOSED' : !b ? 'WAITING_FOR_PLAYERS' : a.ready && b.ready ? 'READY' : 'FULL';
  room.expiresAt = expiry();
}

export function createRooms(store) {
  // One room command at a time, so one user can never end up in two rooms (single server).
  let queue = Promise.resolve();
  const inOrder = (job) => {
    const result = queue.then(job);
    queue = result.catch(() => {});
    return result;
  };

  const edit = (roomId, userId, change) => store.updateRoom(roomId, (room) => {
    const me = room?.players.find((p) => p.userId === userId);
    if (!me || !OPEN.includes(room.status)) throw new RoomError(ErrorCode.ROOM_NOT_FOUND, 'You are not in a lobby.');
    change(room, me);
    settle(room);
  });
  const current = async (userId) => {
    const roomId = await store.findRoomIdByUser(userId);
    if (!roomId) throw new RoomError(ErrorCode.ROOM_NOT_FOUND, 'You are not in a lobby.');
    return roomId;
  };
  const remove = (roomId, userId) => edit(roomId, userId, (room) => {
    room.players = room.players.filter((p) => p.userId !== userId);
    if (room.hostId === userId && room.players[0]) room.hostId = room.players[0].userId;
    room.players.forEach((p) => (p.ready = false));
  });
  const leaveOld = async (userId, keep) => {
    const old = await store.findRoomIdByUser(userId);
    return old && old !== keep ? remove(old, userId) : null;
  };

  return {
    find: async (userId) => {
      const roomId = await store.findRoomIdByUser(userId);
      return roomId ? store.updateRoom(roomId, () => {}) : null;
    },
    create: (user, preferred = PlayerRole.EXPLORER) => inOrder(async () => {
      const left = await leaveOld(user.id);
      for (let tries = 0; ; tries++) {
        try {
          const room = await store.createRoom({ code: newCode(), hostId: user.id, expiresAt: expiry(), players: [{ userId: user.id, role: preferred }] });
          return { room, left };
        } catch (error) {
          if (error.code !== 'P2002' || tries >= 4) throw error;
        }
      }
    }),
    join: (user, code) => inOrder(async () => {
      const roomId = await store.findRoomIdByCode(code);
      const missing = new RoomError(ErrorCode.ROOM_NOT_FOUND, 'No open room has that code.');
      if (!roomId) throw missing;
      // Check before leaving the old room, so a bad code changes nothing.
      const check = (room) => {
        if (!OPEN.includes(room?.status) || room.expiresAt < new Date()) throw missing;
        if (room.players.length >= 2 && !room.players.some((p) => p.userId === user.id)) throw new RoomError(ErrorCode.ROOM_FULL, 'That room already has two players.');
      };
      await store.updateRoom(roomId, check);
      const left = await leaveOld(user.id, roomId);
      const room = await store.updateRoom(roomId, (room) => {
        check(room);
        if (room.players.some((p) => p.userId === user.id)) return;
        const role = room.players[0] ? other(room.players[0].role) : PlayerRole.EXPLORER;
        room.players.push({ userId: user.id, username: user.username, role, ready: false });
        settle(room);
      });
      return { room, left };
    }),
    leave: (userId) => inOrder(async () => remove(await current(userId), userId)),
    // After a mission: a fresh lobby with the same players and roles, nobody ready. A room can only hold one
    // match, so this is a new room with a new code, and the old one stays as the match's history.
    reopen: (oldRoomId) => inOrder(async () => {
      const old = await store.updateRoom(oldRoomId, () => {});
      for (let tries = 0; ; tries++) {
        try {
          const room = await store.createRoom({ code: newCode(), hostId: old.hostId, expiresAt: expiry(), difficulty: old.difficulty, players: old.players.map((p) => ({ userId: p.userId, role: p.role })) });
          return await store.updateRoom(room.id, settle);
        } catch (error) {
          if (error.code !== 'P2002' || tries >= 4) throw error;
        }
      }
    }),
    // Only the host picks the level. Both players must confirm again, so nobody starts a level they did not see.
    selectDifficulty: (userId, difficulty) => inOrder(async () => edit(await current(userId), userId, (room) => {
      if (room.hostId !== userId) throw new RoomError('FORBIDDEN', 'Only the host can choose the difficulty.');
      if (room.difficulty === difficulty) return;
      room.difficulty = difficulty;
      room.players.forEach((p) => (p.ready = false));
    })),
    selectRole: (userId, role) => inOrder(async () => edit(await current(userId), userId, (room, me) => {
      if (me.role === role) return;
      const holder = room.players.find((p) => p !== me && p.role === role);
      if (holder?.ready) throw new RoomError(ErrorCode.ROLE_TAKEN, 'The other player is ready in that role.');
      if (holder) holder.role = me.role;
      me.role = role;
      me.ready = false;
    })),
    ready: (userId, ready) => inOrder(async () => edit(await current(userId), userId, (_room, me) => (me.ready = ready))),
    // Only the host can start, and only when both players are ready. The store checks again inside its transaction.
    start: (userId, facility) => inOrder(async () => store.startMatch(await current(userId), {
      facility,
      check: (room) => {
        if (!room || room.expiresAt < new Date()) throw new RoomError(ErrorCode.ROOM_NOT_FOUND, 'You are not in a lobby.');
        if (room.hostId !== userId) throw new RoomError('FORBIDDEN', 'Only the host can start the game.');
        if (room.status !== 'READY') throw new RoomError(ErrorCode.NOT_READY, 'Both players must be ready.');
      },
    })),
  };
}
