import { defineConfig } from 'vitest/config';

// Needs a disposable PostgreSQL database, configured through the PG* variables.
export default defineConfig({
  test: { name: 'server-integration', include: ['src/**/*.int.test.ts'] },
});
