import { expect, it } from 'vitest';
import { buildApp } from './app.ts';
import type { Database } from './db/database.ts';

const emptyDatabase = {
  select: () => ({ from: () => ({ orderBy: async () => [] }) }),
} as unknown as Database;

function build(pingDatabase = async () => undefined, updaterUrl?: string) {
  return buildApp({
    db: emptyDatabase,
    allowedHosts: ['fit.example.org'],
    version: '1.2.3',
    pingDatabase,
    updaterUrl,
  });
}

it('reports a healthy server on any host, for container health checks', async () => {
  const response = await build().inject('/api/health');
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: 'ok', database: 'up', version: '1.2.3' });
});

it('responds with 503 when the database is down', async () => {
  const app = build(async () => {
    throw new Error('connection refused');
  });
  const response = await app.inject('/api/health');
  expect(response.statusCode).toBe(503);
  expect(response.json()).toMatchObject({ status: 'degraded', database: 'down' });
});

it.each([
  ['the app itself', { host: 'fit.example.org', origin: 'https://fit.example.org' }, 200],
  ['a request without origin', { host: 'fit.example.org:8080' }, 200],
  ['another website', { host: 'fit.example.org', origin: 'https://evil.example' }, 403],
  ['a sandboxed page', { host: 'fit.example.org', origin: 'null' }, 403],
  ['a rebound host name', { host: 'evil.example' }, 403],
])('handles %s', async (_name, headers, status) => {
  const response = await build().inject({ url: '/api/profiles', headers });
  expect(response.statusCode).toBe(status);
});

it('refuses plain text bodies', async () => {
  const response = await build().inject({
    method: 'PUT',
    url: '/api/profiles/3f0c5a52-3f3a-4d55-9d5b-0a4b9a0f7f10',
    headers: { host: 'fit.example.org', 'content-type': 'text/plain' },
    body: '{"name":"x"}',
  });
  expect(response.statusCode).toBe(415);
});

it('says when there is no updater and refuses unknown actions', async () => {
  const headers = { host: 'fit.example.org' };
  const status = await build().inject({ url: '/api/updates', headers });
  expect(status.statusCode).toBe(503);
  const unknown = await build().inject({ method: 'POST', url: '/api/updates/restore', headers });
  expect(unknown.statusCode).toBe(400);
  const connect = (payload: object) =>
    build().inject({
      method: 'POST',
      url: '/api/updates/cloud-connect',
      headers,
      payload,
    });
  const microsoft = '12345678-90ab-4cde-8f01-234567890abc';
  const google = '123-abc.apps.googleusercontent.com';
  const clientSecret = 'GOCSPX-abc_def-123';
  for (const [payload, code] of [
    [{ provider: 'onedrive', clientId: microsoft }, 503],
    [{ provider: 'onedrive', clientId: 'x/../update' }, 400],
    [{ provider: 'google', clientId: google, clientSecret }, 503],
    [{ provider: 'google', clientId: microsoft, clientSecret }, 400],
    [{ provider: 'google', clientId: google, clientSecret: 'not a secret' }, 400],
    [{ provider: 'dropbox', clientId: microsoft }, 400],
  ] as const) {
    expect((await connect(payload)).statusCode).toBe(code);
  }
});
