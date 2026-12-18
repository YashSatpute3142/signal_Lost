// OPTIONAL. Checks the real MySQL store. Skipped in `npm test`; run it with `npm run test:db`.
// It makes its own users and rooms (names start with "dbtest") and removes them afterwards.
// Do not run it while the game server has a match running: it closes matches left RUNNING in the database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const hour = 60 * 60 * 1000;
const facility = { id: 'forgotten-laboratory', name: 'The Forgotten Laboratory', version: 1 };

describe.skipIf(!process.env.RUN_DB_TESTS)('MySQL store (Chat 5 parts)', () => {
  let db;
  let store;
  const tag = `dbtest${Date.now().toString(36)}`;
  const userIds = [];
  const roomIds = [];
  const code = () => Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X');

  // Loaded only when this test really runs, so `npm test` never needs the database client.
  beforeAll(async () => {
    const { PrismaClient } = await import('@prisma/client');
    const { createPrismaStore } = await import('../src/database/store.js');
    db = new PrismaClient();
    store = createPrismaStore(db);
  });

  let counter = 0;
  async function readyRoom() {
    counter += 1;
    const make = (who) => store.createUser({ username: `${tag}${counter}${who}`.slice(0, 20), email: `${tag}${counter}${who}@test.dev`, passwordHash: 'x' });
    const a = await make('a');
    userIds.push(a.id);
    const b = await make('b');
    userIds.push(b.id);
    const room = await store.createRoom({ code: code(), hostId: a.id, expiresAt: new Date(Date.now() + hour), players: [{ userId: a.id, role: 'EXPLORER' }] });
    roomIds.push(room.id);
    await store.updateRoom(room.id, (r) => {
      r.players.push({ userId: b.id, username: b.username, role: 'OPERATOR', ready: true });
      r.players[0].ready = true;
      r.status = 'READY';
    });
    return { room, a, b };
  }

  afterAll(async () => {
    if (!db) return;
    const leftovers = await db.user.findMany({ where: { username: { startsWith: 'dbtest' } }, select: { id: true } });
    userIds.push(...leftovers.map((u) => u.id));
    const matches = await db.match.findMany({ where: { roomId: { in: roomIds } }, select: { id: true } });
    const matchIds = matches.map((m) => m.id);
    await db.radioMessage.deleteMany({ where: { matchId: { in: matchIds } } });
    await db.matchEvent.deleteMany({ where: { matchId: { in: matchIds } } });
    await db.matchPlayer.deleteMany({ where: { matchId: { in: matchIds } } });
    await db.match.deleteMany({ where: { id: { in: matchIds } } });
    await db.gameRoom.deleteMany({ where: { id: { in: roomIds } } });
    await db.session.deleteMany({ where: { userId: { in: userIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.$disconnect();
  });

  it('starts a match, records an event and ends it', async () => {
    const { room, a } = await readyRoom();
    const started = await store.startMatch(room.id, { facility, check: (r) => expect(r.status).toBe('READY') });
    expect(started.room.status).toBe('STARTED');
    const match = await db.match.findUnique({ where: { id: started.matchId }, include: { players: true } });
    expect(match.players).toHaveLength(2);
    expect((await db.gameRoom.findUnique({ where: { id: room.id } })).status).toBe('STARTED');
    await expect(store.startMatch(room.id, { facility, check: () => {} })).rejects.toBeTruthy(); // one match per room

    await store.addMatchEvent(started.matchId, { eventType: 'MATCH_STARTED', actorId: a.id, payload: { test: true } });
    expect(await db.matchEvent.count({ where: { matchId: started.matchId } })).toBe(1);

    await store.endMatch(started.matchId, { status: 'ABANDONED' });
    expect((await db.match.findUnique({ where: { id: started.matchId } })).status).toBe('ABANDONED');
    expect((await db.gameRoom.findUnique({ where: { id: room.id } })).status).toBe('COMPLETED');
  });

  it('saves a radio message and marks it delivered', async () => {
    const { room, a } = await readyRoom();
    const { matchId } = await store.startMatch(room.id, { facility, check: () => {} });
    const id = `${tag}-radio`;
    await store.addRadioMessage({ id, matchId, senderId: a.id, content: 'x'.repeat(200) });
    await store.markRadioDelivered(id);
    expect(await db.radioMessage.findUnique({ where: { id } })).toMatchObject({ status: 'DELIVERED', content: 'x'.repeat(200) });
  });

  it('closes matches left running by a stopped server', async () => {
    const { room } = await readyRoom();
    const { matchId } = await store.startMatch(room.id, { facility, check: () => {} });
    expect(await store.abandonOrphans()).toBeGreaterThanOrEqual(1);
    expect((await db.match.findUnique({ where: { id: matchId } })).status).toBe('ABANDONED');
  });

  it('cleanup removes expired sessions and unplayed rooms but keeps rooms that had a match', async () => {
    const { room: played, a } = await readyRoom();
    await store.startMatch(played.id, { facility, check: () => {} });
    await db.gameRoom.update({ where: { id: played.id }, data: { expiresAt: new Date(Date.now() - hour) } });
    const stale = await store.createRoom({ code: code(), hostId: a.id, expiresAt: new Date(Date.now() - hour), players: [{ userId: a.id, role: 'EXPLORER' }] });
    roomIds.push(stale.id);
    await store.createSession({ tokenHash: `${tag}-old`, userId: a.id, expiresAt: new Date(Date.now() - hour) });

    const deleted = await store.deleteExpired(new Date());
    expect(deleted.sessions).toBeGreaterThanOrEqual(1);
    expect(deleted.rooms).toBeGreaterThanOrEqual(1);
    expect(await db.gameRoom.findUnique({ where: { id: stale.id } })).toBeNull();
    expect(await db.gameRoom.findUnique({ where: { id: played.id } })).not.toBeNull();
  });
});
