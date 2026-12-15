import { createApp } from './app.js';
import { createPrismaStore } from './database/store.js';

const { DATABASE_URL, SESSION_SECRET, FRONTEND_URL, PORT = 4000, NODE_ENV } = process.env;
if (!DATABASE_URL || !FRONTEND_URL || !SESSION_SECRET || SESSION_SECRET.length < 32 || SESSION_SECRET.startsWith('replace-')) {
  throw new Error('Check .env: DATABASE_URL, FRONTEND_URL and a random SESSION_SECRET (32+ characters) are required.');
}
const { server } = createApp({ store: createPrismaStore(), secret: SESSION_SECRET, origin: FRONTEND_URL, production: NODE_ENV === 'production' });
server.listen(PORT, () => console.log(`Signal Lost server on http://localhost:${PORT}`));
