// Test stand-in for database/store.js.
export function memoryStore() {
  const users = [], sessions = new Map(), rooms = new Map(), matches = [];
  const open = (r) => ['WAITING_FOR_PLAYERS', 'FULL', 'READY'].includes(r.status);
  const name = (id) => users.find((u) => u.id === id).username;
  return {
    async ping() {},
    matches,
    rooms,
    sessions,
    createUser: async (data) => {
      if (users.some((u) => u.email === data.email || u.username === data.username)) throw Object.assign(new Error('dup'), { code: 'P2002' });
      const user = { id: `u${users.length}`, ...data };
      users.push(user);
      return { id: user.id, username: user.username };
    },
    findUserByEmail: async (email) => users.find((u) => u.email === email),
    createSession: async (s) => sessions.set(s.tokenHash, s),
    findSession: async (hash) => {
      const s = sessions.get(hash);
      return s && { ...s, user: { id: s.userId, username: name(s.userId) } };
    },
    deleteSession: async (hash) => sessions.delete(hash),
    createRoom: async (data) => {
      const room = { difficulty: 'EASY', ...data, id: `r${rooms.size}`, status: 'WAITING_FOR_PLAYERS', players: data.players.map((p) => ({ ...p, username: name(p.userId), ready: false })) };
      rooms.set(room.id, room);
      return structuredClone(room);
    },
    findRoomIdByUser: async (id) => [...rooms.values()].find((r) => open(r) && r.players.some((p) => p.userId === id))?.id,
    findRoomIdByCode: async (code) => [...rooms.values()].find((r) => r.code === code)?.id,
    updateRoom: async (id, change) => {
      const room = structuredClone(rooms.get(id));
      change(room);
      rooms.set(id, room);
      return structuredClone(room);
    },
    startMatch: async (id, { facility, check }) => {
      const room = structuredClone(rooms.get(id));
      check(room);
      const match = { id: `m${matches.length}`, roomId: id, facilityId: facility.id, status: 'RUNNING', endedAt: null, events: [] };
      matches.push(match);
      room.status = 'STARTED';
      room.expiresAt = null;
      rooms.set(id, room);
      return { room: structuredClone(room), matchId: match.id };
    },
    endMatch: async (matchId, { status, endedAt = new Date() }) => {
      const match = matches.find((m) => m.id === matchId);
      Object.assign(match, { status, endedAt });
      rooms.get(match.roomId).status = 'COMPLETED';
    },
    finishMatch: async (matchId, { status, endedAt = new Date(), result, objectives }) => {
      const match = matches.find((m) => m.id === matchId);
      Object.assign(match, { status, endedAt, result: { ...result, createdAt: endedAt }, objectives });
      rooms.get(match.roomId).status = 'COMPLETED';
    },
    listResults: async (userId) => matches
      .filter((m) => m.result && rooms.get(m.roomId).players.some((p) => p.userId === userId))
      .map((m) => ({ matchId: m.id, outcome: m.result.outcome, score: m.result.score, durationMs: m.result.duration, createdAt: m.result.createdAt, role: rooms.get(m.roomId).players.find((p) => p.userId === userId).role }))
      .reverse(),
    findResult: async (matchId, userId) => {
      const match = matches.find((m) => m.id === matchId);
      const player = match?.result && rooms.get(match.roomId).players.find((p) => p.userId === userId);
      if (!player) return null;
      const { health = null, objectives = [], breakdown = [] } = match.events.findLast((e) => e.eventType === 'MISSION_ENDED')?.payload ?? {};
      return { matchId, outcome: match.result.outcome, score: match.result.score, durationMs: match.result.duration, createdAt: match.result.createdAt, role: player.role, health, objectives, breakdown };
    },
    addRadioMessage: async () => {},
    markRadioDelivered: async () => {},
    addMatchEvent: async (matchId, event) => {
      matches.find((m) => m.id === matchId).events.push(event);
    },
    abandonOrphans: async () => {
      const running = matches.filter((m) => ['RUNNING', 'PAUSED'].includes(m.status));
      for (const m of running) {
        m.status = 'ABANDONED';
        rooms.get(m.roomId).status = 'COMPLETED';
      }
      return running.length;
    },
    deleteExpired: async (now = new Date()) => {
      let removedSessions = 0, removedRooms = 0;
      for (const [hash, s] of sessions) if (s.expiresAt < now) { sessions.delete(hash); removedSessions += 1; }
      for (const [id, r] of rooms) {
        if (r.expiresAt && r.expiresAt < now && !matches.some((m) => m.roomId === id)) { rooms.delete(id); removedRooms += 1; }
      }
      return { sessions: removedSessions, rooms: removedRooms };
    },
  };
}
