import { createApp } from './app.js';
import { startCleanup } from './database/cleanup.js';
import { createPrismaStore } from './database/store.js';
import { createIceSource } from './modules/voice-ice.js';
import { STUN } from './modules/communication/communication.js';

const { DATABASE_URL, SESSION_SECRET, FRONTEND_URL, PORT = 4000, NODE_ENV } = process.env;
if (!DATABASE_URL || !FRONTEND_URL || !SESSION_SECRET || SESSION_SECRET.length < 32 || SESSION_SECRET.startsWith('replace-')) {
  throw new Error('Check .env: DATABASE_URL, FRONTEND_URL and a random SESSION_SECRET (32+ characters) are required.');
}
const { RADIO_TEST_SIGNAL, STUN_SERVER_URL, TURN_SERVER_URL, TURN_USERNAME, TURN_CREDENTIAL, TURN_KEY_ID, TURN_KEY_API_TOKEN, TRUST_PROXY } = process.env;
const iceServers = createIceSource({ stun: STUN_SERVER_URL || STUN, turnUrl: TURN_SERVER_URL, turnUser: TURN_USERNAME, turnPassword: TURN_CREDENTIAL, keyId: TURN_KEY_ID, apiToken: TURN_KEY_API_TOKEN });
const store = createPrismaStore();
const { server, sessions } = createApp({ store, secret: SESSION_SECRET, origin: FRONTEND_URL, production: NODE_ENV === 'production', testSignal: RADIO_TEST_SIGNAL, iceServers, trustProxy: Number(TRUST_PROXY) || 0 });
const orphans = await sessions.recover();
if (orphans) console.log(`Closed ${orphans} match(es) that were running when the server stopped.`);
startCleanup(store);
server.listen(PORT, () => console.log(`Signal Lost server on http://localhost:${PORT}`));
