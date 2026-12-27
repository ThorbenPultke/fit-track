import { defineConfig } from '@playwright/test';

const args = process.env.E2E_CHROMIUM_ARGS?.split(';') ?? [];

// Expects a running stack with a disposable database, see scripts/e2e.
// E2E_CHROMIUM_ARGS holds extra browser flags, separated by semicolons.
export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  fullyParallel: true,
  forbidOnly: true,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    locale: 'en-GB',
    timezoneId: 'Europe/Berlin',
    trace: 'retain-on-failure',
    launchOptions: { args },
  },
});
