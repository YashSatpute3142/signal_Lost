import { describe, expect, it, vi } from 'vitest';

const handlers = {};
const emitted = [];
vi.mock('socket.io-client', () => ({
  io: () => ({
    on: (event, fn) => { handlers[event] = fn; },
    disconnect: () => {},
    timeout: () => ({ emitWithAck: async (event, data) => { emitted.push({ event, data }); return { ok: true, data: { messageId: 'm1', sentAt: 5 } }; } }),
  }),
}));
const { sendRadio, signedIn, useSession } = await import('../src/socket/session.js');

describe('radio delivery status in the browser', () => {
  it('goes Sending, Sent, then Delivered only when the server reports it', async () => {
    signedIn({ id: 'u1', username: 'maya' });
    useSession.setState({ match: { role: 'EXPLORER' }, radio: [] });
    const sending = sendRadio('hello');
    expect(useSession.getState().radio[0].status).toBe('SENDING');
    await sending;
    expect(useSession.getState().radio[0]).toMatchObject({ id: 'm1', status: 'SENT' });
    handlers['radio:status']({ messageId: 'm1', status: 'DELIVERED' });
    expect(useSession.getState().radio[0].status).toBe('DELIVERED');
  });

  it('confirms a message from the partner', () => {
    handlers['radio:message']({ id: 'm2', senderRole: 'OPERATOR', content: 'copy', sentAt: 6 });
    expect(emitted.at(-1)).toMatchObject({ event: 'radio:ack', data: { messageId: 'm2' } });
  });
});
