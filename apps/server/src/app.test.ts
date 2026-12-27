import { expect, it } from 'vitest';
import { buildApp } from './app.ts';

it('reports a healthy server', async () => {
  const app = buildApp({ version: '1.2.3', pingDatabase: async () => undefined });
  const response = await app.inject('/api/health');

  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: 'ok', database: 'up', version: '1.2.3' });
});

it('responds with 503 when the database is down', async () => {
  const app = buildApp({
    version: '1.2.3',
    pingDatabase: async () => {
      throw new Error('connection refused');
    },
  });
  const response = await app.inject('/api/health');

  expect(response.statusCode).toBe(503);
  expect(response.json()).toMatchObject({ status: 'degraded', database: 'down' });
});
