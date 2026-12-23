import { PrismaClient } from '@prisma/client';

const userFields = { id: true, username: true };

export function createPrismaStore(db = new PrismaClient()) {
  const toRoom = (r) => r && {
    id: r.id, code: r.code, hostId: r.hostId, status: r.status, expiresAt: r.expiresAt, difficulty: r.difficulty,
    players: r.members.map((m) => ({ userId: m.userId, username: m.user.username, role: m.role, ready: m.isReady })),
  };
  const include = { members: { include: { user: { select: userFields } }, orderBy: { joinedAt: 'asc' } } };

  return {
    ping: () => db.$queryRaw`SELECT 1`,
    createUser: (data) => db.user.create({ data, select: userFields }),
    findUserByEmail: (email) => db.user.findUnique({ where: { email } }),
    createSession: (data) => db.session.create({ data }),
    findSession: (tokenHash) => db.session.findFirst({
      where: { tokenHash, expiresAt: { gt: new Date() } },
      include: { user: { select: userFields } },
    }),
    deleteSession: (tokenHash) => db.session.deleteMany({ where: { tokenHash } }),

    createRoom: async ({ code, hostId, expiresAt, players, difficulty }) => toRoom(await db.gameRoom.create({
      data: { code, hostId, expiresAt, ...(difficulty ? { difficulty } : {}), members: { create: players.map((p) => ({ userId: p.userId, role: p.role })) } },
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
      await tx.gameRoom.update({ where: { id: roomId }, data: { status: room.status, hostId: room.hostId, expiresAt: room.expiresAt, difficulty: room.difficulty } });
      return room;
    }),

    // Starts the match in one transaction: checks the room, makes the Match and its two players, marks the room STARTED.
    startMatch: (roomId, { facility, check }) => db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM \`GameRoom\` WHERE id = ${roomId} FOR UPDATE`;
      const room = toRoom(await tx.gameRoom.findUnique({ where: { id: roomId }, include }));
      check(room);
      await tx.facility.upsert({
        where: { id: facility.id },
        update: { name: facility.name, version: facility.version },
        create: { id: facility.id, name: facility.name, version: facility.version },
      });
      const match = await tx.match.create({
        data: { roomId, facilityId: facility.id, players: { create: room.players.map((p) => ({ userId: p.userId, role: p.role })) } },
      });
      await tx.gameRoom.update({ where: { id: roomId }, data: { status: 'STARTED', expiresAt: null } });
      return { room: { ...room, status: 'STARTED', expiresAt: null }, matchId: match.id };
    }),
    endMatch: (matchId, { status, endedAt = new Date() }) => db.$transaction(async (tx) => {
      const match = await tx.match.update({ where: { id: matchId }, data: { status, endedAt } });
      await tx.gameRoom.update({ where: { id: match.roomId }, data: { status: 'COMPLETED' } });
    }),
    // A finished mission: status, the result, and how each objective ended, all in one transaction.
    finishMatch: (matchId, { status, endedAt = new Date(), facilityId, result, objectives }) => db.$transaction(async (tx) => {
      const match = await tx.match.update({ where: { id: matchId }, data: { status, endedAt } });
      await tx.gameRoom.update({ where: { id: match.roomId }, data: { status: 'COMPLETED' } });
      await tx.matchResult.create({ data: { matchId, outcome: result.outcome, score: result.score, duration: result.duration } });
      for (const o of objectives) {
        const row = await tx.objective.upsert({
          where: { facilityId_key: { facilityId, key: o.key } },
          update: { title: o.title, description: o.description, isOptional: o.optional },
          create: { facilityId, key: o.key, title: o.title, description: o.description, isOptional: o.optional },
        });
        await tx.objectiveProgress.create({ data: { matchId, objectiveId: row.id, status: o.status, completedAt: o.completedAt } });
      }
    }),
    // Newest first. Only matches this user played.
    listResults: async (userId) => (await db.matchResult.findMany({
      where: { match: { players: { some: { userId } } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { match: { select: { players: { where: { userId }, select: { role: true } } } } },
    })).map((r) => ({ matchId: r.matchId, outcome: r.outcome, score: r.score, durationMs: r.duration, createdAt: r.createdAt, role: r.match.players[0].role })),
    // One result with its details (health, objectives, score breakdown), or null if this user did not play it.
    findResult: async (matchId, userId) => {
      const r = await db.matchResult.findFirst({
        where: { matchId, match: { players: { some: { userId } } } },
        include: { match: { select: { players: { where: { userId }, select: { role: true } } } } },
      });
      if (!r) return null;
      const ended = await db.matchEvent.findFirst({ where: { matchId, eventType: 'MISSION_ENDED' }, orderBy: { createdAt: 'desc' } });
      const { health = null, objectives = [], breakdown = [] } = ended?.payload ?? {};
      return { matchId, outcome: r.outcome, score: r.score, durationMs: r.duration, createdAt: r.createdAt, role: r.match.players[0].role, health, objectives, breakdown };
    },
    addMatchEvent: (matchId, { eventType, actorId = null, payload = {} }) => db.matchEvent.create({ data: { matchId, eventType, actorId, payload } }),

    addRadioMessage: (data) => db.radioMessage.create({ data }),
    markRadioDelivered: (id) => db.radioMessage.update({ where: { id }, data: { status: 'DELIVERED' } }),

    // After a server restart nothing is running in memory, so matches still marked RUNNING or PAUSED are closed.
    abandonOrphans: async (now = new Date()) => {
      const matches = await db.match.findMany({ where: { status: { in: ['RUNNING', 'PAUSED'] } }, select: { id: true, roomId: true } });
      if (matches.length === 0) return 0;
      await db.$transaction([
        db.match.updateMany({ where: { id: { in: matches.map((m) => m.id) } }, data: { status: 'ABANDONED', endedAt: now } }),
        db.gameRoom.updateMany({ where: { id: { in: matches.map((m) => m.roomId) } }, data: { status: 'COMPLETED' } }),
      ]);
      return matches.length;
    },

    // Rooms that became a match are kept as history. Everything else past its expiry goes.
    deleteExpired: async (now = new Date()) => {
      const sessions = await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
      const rooms = await db.gameRoom.deleteMany({ where: { expiresAt: { lt: now }, match: { is: null } } });
      return { sessions: sessions.count, rooms: rooms.count };
    },
  };
}
