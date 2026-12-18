import { afterEach, describe, expect, it } from 'vitest';
import { startServer, wait } from './helpers.js';

let server;
afterEach(() => server.close());

async function match(options) {
  server = await startServer(options);
  const { a, b } = await server.readyPair(); // a: Explorer, b: Operator
  await a.send('game:start');
  const { matchId } = await a.waitFor('game:started');
  return { a, b, matchId };
}

describe('radio, signals and voice setup', () => {
  it('accepts, delivers, confirms and restores', async () => {
    const { a, b, matchId } = await match();
    const { data } = await a.send('radio:send', { content: 'hello' });
    expect(data).toEqual({ messageId: expect.any(String), sentAt: expect.any(Number) });
    await b.waitFor('radio:message');
    expect(a.last('radio:status')).toBeUndefined();
    expect((await a.send('radio:ack', { messageId: data.messageId })).ok).toBe(false);
    await b.send('radio:ack', { messageId: data.messageId });
    expect(await a.waitFor('radio:status')).toEqual({ messageId: data.messageId, status: 'DELIVERED' });
    await b.send('signal:send', { type: 'STOP' });
    await b.send('session:resume', { matchId });
    const { radioLog } = await b.waitFor('session:restored');
    expect(radioLog.map((e) => e.kind)).toEqual(['radio', 'signal']);
    expect(radioLog[0].status).toBe('DELIVERED');
  });

  it('enforces signal roles and message length', async () => {
    const { a, b } = await match();
    expect((await a.send('signal:send', { type: 'STOP' })).error.code).toBe('FORBIDDEN_ROLE');
    expect((await b.send('signal:send', { type: 'HELP' })).error.code).toBe('FORBIDDEN_ROLE');
    expect((await a.send('signal:send', { type: 'HELP' })).ok).toBe(true);
    expect((await b.waitFor('signal:received')).position).toBeDefined();
    expect((await a.send('radio:send', { content: 'x'.repeat(201) })).error.code).toBe('INVALID_PAYLOAD');
  });

  it('delays text on a weak test signal', async () => {
    const { a, b } = await match({ testSignal: 'WEAK' });
    await a.send('radio:send', { content: 'slow' });
    await wait(500);
    expect(b.last('radio:message')).toBeUndefined();
    await b.waitFor('radio:message');
  });

  it('ignores the test signal in production and refuses voice when critical', async () => {
    let { a } = await match({ testSignal: 'CRITICAL' });
    expect((await a.send('voice:join')).error.code).toBe('VOICE_UNAVAILABLE');
    await server.close();
    // The same setting with production on must have no effect.
    ({ a } = await match({ testSignal: 'CRITICAL', production: true }));
    expect((await a.send('voice:join')).ok).toBe(true);
  });

  it('relays voice setup only between joined players, with its own limit', async () => {
    const { a, b } = await match();
    expect((await a.send('voice:offer', { sdp: 'o' })).error.code).toBe('NOT_IN_VOICE');
    expect((await a.send('voice:join')).data).toMatchObject({ initiator: true, peerRole: 'OPERATOR', peerJoined: false });
    await b.send('voice:join');
    await a.waitFor('voice:peer-ready');
    expect((await b.send('voice:offer', { sdp: 'o' })).error.code).toBe('FORBIDDEN_ROLE');
    await a.send('voice:offer', { sdp: 'o' });
    expect(await b.waitFor('voice:offer')).toEqual({ sdp: 'o' });
    for (let i = 0; i < 40; i++) expect((await a.send('voice:ice-candidate', { candidate: { candidate: 'c' } })).ok).toBe(true);
    await a.send('voice:leave');
    await b.waitFor('voice:leave');
  });
});
