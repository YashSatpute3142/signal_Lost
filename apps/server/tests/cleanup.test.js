import { describe, expect, it } from 'vitest';
import { startCleanup } from '../src/database/cleanup.js';
import { memoryStore } from './memory-store.js';

const quiet = { log: () => {}, error: () => {} };
const hour = 60 * 60 * 1000;

describe('cleanup job', () => {
  it('removes expired sessions and lobbies, keeps live ones and rooms that had a match', async () => {
    const store = memoryStore();
    const now = new Date('2026-12-16T12:00:00Z');
    await store.createSession({ tokenHash: 'old', userId: 'u0', expiresAt: new Date(now - hour) });
    await store.createSession({ tokenHash: 'new', userId: 'u0', expiresAt: new Date(+now + hour) });
    store.rooms.set('stale', { id: 'stale', status: 'WAITING_FOR_PLAYERS', expiresAt: new Date(now - hour), players: [] });
    store.rooms.set('fresh', { id: 'fresh', status: 'FULL', expiresAt: new Date(+now + hour), players: [] });
    store.rooms.set('played', { id: 'played', status: 'COMPLETED', expiresAt: new Date(now - hour), players: [] });
    store.matches.push({ id: 'm', roomId: 'played', status: 'ABANDONED', events: [] });

    const job = startCleanup(store, { now: () => now, log: quiet });
    expect(await job.first).toEqual({ sessions: 1, rooms: 1 });
    expect(await job.run()).toEqual({ sessions: 0, rooms: 0 }); // nothing left to remove
    job.stop();
    expect([...store.sessions.keys()]).toEqual(['new']);
    expect([...store.rooms.keys()].sort()).toEqual(['fresh', 'played']);
  });

  it('survives a database error', async () => {
    const store = { deleteExpired: async () => { throw new Error('db down'); } };
    const job = startCleanup(store, { log: quiet });
    expect(await job.first).toBeNull();
    job.stop();
  });
});
