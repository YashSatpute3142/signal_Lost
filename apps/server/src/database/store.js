import { PrismaClient } from '@prisma/client';

const userFields = { id: true, username: true };

export function createPrismaStore(db = new PrismaClient()) {
  const toRoom = (r) => r && {
    id: r.id, code: r.code, hostId: r.hostId, status: r.status, expiresAt: r.expiresAt,
    players: r.members.map((m) => ({ userId: m.userId, username: m.user.username, role: m.role, ready: m.isReady })),
  };
  const include = { members: { include: { user: { select: userFields } }, orderBy: { joinedAt: 'asc' } } };

  return {
    createUser: (data) => db.user.create({ data, select: userFields }),
    findUserByEmail: (email) => db.user.findUnique({ where: { email } }),
    createSession: (data) => db.session.create({ data }),
    findSession: (tokenHash) => db.session.findFirst({
      where: { tokenHash, expiresAt: { gt: new Date() } },
      include: { user: { select: userFields } },
    }),
    deleteSession: (tokenHash) => db.session.deleteMany({ where: { tokenHash } }),

    createRoom: async ({ code, hostId, expiresAt, players }) => toRoom(await db.gameRoom.create({
      data: { code, hostId, expiresAt, members: { create: players.map((p) => ({ userId: p.userId, role: p.role })) } },
      include,
    })),
    findRoomIdByUser: async (userId) => (await db.roomMember.findFirst({
      where: { userId, room: { status: { in: ['WAITING_FOR_PLAYERS', 'FULL', 'READY'] } } },
    }))?.roomId,
    findRoomIdByCode: async (code) => (await db.gameRoom.findUnique({ where: { code } }))?.id,

    // Locks the room row, lets `change` edit a copy, then saves it, all in one transaction.
    updateRoom: (roomId, change) => db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM \`GameRoom\` WHERE id = ${roomId} FOR UPDATE`;
      const row = await tx.gameRoom.findUnique({ where: { id: roomId }, include });
      const room = toRoom(row);
      change(room);
      if (!room) return room;
      const joined = new Map(row.members.map((m) => [m.userId, m.joinedAt]));
      await tx.roomMember.deleteMany({ where: { roomId } });
      await tx.roomMember.createMany({
        data: room.players.map((p) => ({ roomId, userId: p.userId, role: p.role, isReady: p.ready, joinedAt: joined.get(p.userId) })),
      });
      await tx.gameRoom.update({ where: { id: roomId }, data: { status: room.status, hostId: room.hostId, expiresAt: room.expiresAt } });
      return room;
    }),
  };
}
