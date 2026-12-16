// Runs the optional database test against the database in .env. Works on Windows, macOS and Linux.
import { spawnSync } from 'node:child_process';

const result = spawnSync(
  process.execPath,
  ['--env-file=.env', 'node_modules/vitest/vitest.mjs', 'run', 'apps/server/tests/prisma-store.test.js'],
  { stdio: 'inherit', env: { ...process.env, RUN_DB_TESTS: '1' } },
);
process.exit(result.status ?? 1);
