import { createApp } from './app.js';
import { startCleanup } from './database/cleanup.js';
import { createPrismaStore } from './database/store.js';
import { STUN } from './modules/communication/communication.js';

const { DATABASE_URL, SESSION_SECRET, FRONTEND_URL, PORT = 4000, NODE_ENV } = process.env;
if (!DATABASE_URL || !FRONTEND_URL || !SESSION_SECRET || SESSION_SECRET.length < 32 || SESSION_SECRET.startsWith('replace-')) {
  throw new Error('Check .env: DATABASE_URL, FRONTEND_URL and a random SESSION_SECRET (32+ characters) are required.');
}
const { RADIO_TEST_SIGNAL, STUN_SERVER_URL, TURN_SERVER_URL, TURN_USERNAME, TURN_CREDENTIAL } = process.env;
const iceServers = [{ urls: STUN_SERVER_URL || STUN }];
if (TURN_SERVER_URL) iceServers.push({ urls: TURN_SERVER_URL, username: TURN_USERNAME, credential: TURN_CREDENTIAL });
const store = createPrismaStore();
const { server, sessions } = createApp({ store, secret: SESSION_SECRET, origin: FRONTEND_URL, production: NODE_ENV === 'production', testSignal: RADIO_TEST_SIGNAL, iceServers });
const orphans = await sessions.recover();
if (orphans) console.log(`Closed ${orphans} match(es) that were running when the server stopped.`);
startCleanup(store);
server.listen(PORT, () => console.log(`Signal Lost server on http://localhost:${PORT}`));
