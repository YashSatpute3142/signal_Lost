// Test stand-in for database/store.js.
export function memoryStore() {
  const users = [], sessions = new Map(), rooms = new Map();
  const open = (r) => ['WAITING_FOR_PLAYERS', 'FULL', 'READY'].includes(r.status);
  const name = (id) => users.find((u) => u.id === id).username;
  return {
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
      const room = { ...data, id: `r${rooms.size}`, status: 'WAITING_FOR_PLAYERS', players: data.players.map((p) => ({ ...p, username: name(p.userId), ready: false })) };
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
  };
}
