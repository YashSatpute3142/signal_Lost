export default {
  testDir: 'apps/web/e2e',
  testMatch: '*.e2e.js',
  timeout: 60000,
  use: { baseURL: process.env.E2E_URL || 'http://localhost:5173' },
};
