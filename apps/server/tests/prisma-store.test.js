// OPTIONAL. Checks the real MySQL store. Skipped in `npm test`; run it with `npm run test:db`.
// It makes its own users and rooms (names start with "dbtest") and removes them afterwards.
// Do not run it while the game server has a match running: it closes matches left RUNNING in the database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const hour = 60 * 60 * 1000;
const facility = { id: 'forgotten-laboratory', name: 'The Forgotten Laboratory', version: 1 };

describe.skipIf(!process.env.RUN_DB_TESTS)('MySQL store (Chat 5 and 8 parts)', () => {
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

  it('keeps the difficulty of a room (Chat 9)', async () => {
    const { room } = await readyRoom();
    expect(room.difficulty).toBe('EASY');
    await store.updateRoom(room.id, (r) => { r.difficulty = 'DEATH'; });
    expect((await store.updateRoom(room.id, () => {})).difficulty).toBe('DEATH');
  });

  afterAll(async () => {
    if (!db) return;
    const leftovers = await db.user.findMany({ where: { username: { startsWith: 'dbtest' } }, select: { id: true } });
    userIds.push(...leftovers.map((u) => u.id));
    const matches = await db.match.findMany({ where: { roomId: { in: roomIds } }, select: { id: true } });
    const matchIds = matches.map((m) => m.id);
    await db.radioMessage.deleteMany({ where: { matchId: { in: matchIds } } });
    await db.matchEvent.deleteMany({ where: { matchId: { in: matchIds } } });
    await db.matchResult.deleteMany({ where: { matchId: { in: matchIds } } });
    await db.objectiveProgress.deleteMany({ where: { matchId: { in: matchIds } } });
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

  it('saves a finished mission with its objectives and reads it back, only for the players', async () => {
    const { room, a, b } = await readyRoom();
    const { matchId } = await store.startMatch(room.id, { facility, check: () => {} });
    const objectives = [
      { key: 'GENERATOR', title: 'Restart the generator', description: 'd', optional: false, status: 'COMPLETED', completedAt: new Date() },
      { key: 'RESEARCH_DATA', title: 'Recover the research data', description: 'd', optional: true, status: 'FAILED', completedAt: null },
      { key: 'EXTRACTION', title: 'Reach extraction', description: 'd', optional: false, status: 'FAILED', completedAt: null },
    ];
    const ended = { reason: 'TIME_UP', health: 75, objectives: objectives.map(({ key, status }) => ({ key, status })), breakdown: [{ key: 'GENERATOR', points: 500, earned: true }] };
    await store.finishMatch(matchId, { status: 'FAILED', facilityId: facility.id, result: { outcome: 'FAILURE', score: 500, duration: 1200000 }, objectives });
    await store.addMatchEvent(matchId, { eventType: 'MISSION_ENDED', payload: ended });

    expect((await db.match.findUnique({ where: { id: matchId } })).status).toBe('FAILED');
    expect((await db.gameRoom.findUnique({ where: { id: room.id } })).status).toBe('COMPLETED');
    expect(await db.objectiveProgress.count({ where: { matchId } })).toBe(3);
    // Saving the same objectives for a second match reuses the objective rows.
    const { room: second, a: secondA } = await readyRoom();
    const next = await store.startMatch(second.id, { facility, check: () => {} });
    await store.finishMatch(next.matchId, { status: 'FAILED', facilityId: facility.id, result: { outcome: 'FAILURE', score: 0, duration: 5000 }, objectives });
    expect(await db.objective.count({ where: { facilityId: facility.id, key: 'GENERATOR' } })).toBe(1);
    await expect(store.finishMatch(matchId, { status: 'FAILED', facilityId: facility.id, result: { outcome: 'FAILURE', score: 1, duration: 1 }, objectives })).rejects.toBeTruthy(); // one result per match

    const list = await store.listResults(a.id);
    // Each player sees only their own mission (the second room has two other players).
    expect(list.map((r) => r.matchId)).toEqual([matchId]);
    expect(list[0]).toMatchObject({ outcome: 'FAILURE', score: 500, durationMs: 1200000, role: expect.any(String) });
    expect(await store.listResults(secondA.id)).toMatchObject([{ matchId: next.matchId, outcome: 'FAILURE', score: 0, durationMs: 5000 }]);
    expect(await store.findResult(matchId, b.id)).toMatchObject({ outcome: 'FAILURE', score: 500, durationMs: 1200000, health: 75, role: 'OPERATOR' });
    expect((await store.findResult(matchId, a.id)).objectives).toHaveLength(3);
    const outsider = await store.createUser({ username: `${tag}out`.slice(0, 20), email: `${tag}out@test.dev`, passwordHash: 'x' });
    userIds.push(outsider.id);
    expect(await store.findResult(matchId, outsider.id)).toBeNull();
    expect(await store.listResults(outsider.id)).toEqual([]);
  });

  it('puts the same players in a new room after a finished mission, and a second match can start there', async () => {
    const { room, a, b } = await readyRoom();
    const { matchId } = await store.startMatch(room.id, { facility, check: () => {} });
    await store.finishMatch(matchId, { status: 'COMPLETED', facilityId: facility.id, result: { outcome: 'SUCCESS', score: 1, duration: 1 }, objectives: [] });
    expect(await store.findRoomIdByUser(a.id)).toBeFalsy(); // the finished match's room is closed

    // What rooms.reopen does: read the old room (it is COMPLETED), then make a new one with the same players and roles.
    const old = await store.updateRoom(room.id, () => {});
    expect(old.status).toBe('COMPLETED');
    const next = await store.createRoom({ code: code(), hostId: old.hostId, expiresAt: new Date(Date.now() + hour), players: old.players.map((p) => ({ userId: p.userId, role: p.role })) });
    roomIds.push(next.id);
    expect(next.id).not.toBe(room.id);
    await store.updateRoom(next.id, (r) => { r.status = 'FULL'; });
    expect(await store.findRoomIdByUser(a.id)).toBe(next.id);
    expect(await store.findRoomIdByUser(b.id)).toBe(next.id);
    const fresh = await store.updateRoom(next.id, () => {});
    expect(fresh.players.map((p) => [p.userId, p.role, p.ready])).toEqual(old.players.map((p) => [p.userId, p.role, false]));

    await store.updateRoom(next.id, (r) => { r.players.forEach((p) => { p.ready = true; }); r.status = 'READY'; });
    const second = await store.startMatch(next.id, { facility, check: () => {} });
    expect(second.matchId).not.toBe(matchId);
    expect(await db.match.count({ where: { roomId: { in: [room.id, next.id] } } })).toBe(2);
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
