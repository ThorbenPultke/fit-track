import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { name: 'updater', include: ['src/**/*.test.ts'], exclude: ['src/**/*.int.test.ts'] },
});
