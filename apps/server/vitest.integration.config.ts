import { defineConfig } from 'vitest/config';

// Needs a disposable PostgreSQL database, configured through the PG* variables.
export default defineConfig({
  test: {
    name: 'server-integration',
    include: ['src/**/*.int.test.ts'],
    // The files share one database and change its sync epoch.
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
