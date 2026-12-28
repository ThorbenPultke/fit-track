import { createServer, type Server } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { backupName, parseBackups } from './backups.ts';
import { Cloud, planUpload } from './cloud.ts';
import { googleDrive } from './google-drive.ts';
import { oneDrive } from './onedrive.ts';

const day = (number: number) => backupName('daily', new Date(Date.UTC(2026, 0, number, 3)));
const listed = (names: string[], bytes = 5) =>
  parseBackups(names.map((name) => `${bytes} ${name}`).join('\n'));
const remote = (names: string[], bytes = 5) =>
  listed(names, bytes).map((backup) => ({ ...backup, id: backup.name }));
const names = (backups: { name: string }[]) => backups.map(({ name }) => name).toSorted();

it('keeps as many backups in OneDrive as here', () => {
  const days = Array.from({ length: 16 }, (_, index) => day(index + 1));
  const plan = planUpload(listed(days.slice(2)), remote(days.slice(0, 14)));
  expect(names(plan.upload)).toEqual(days.slice(14));
  expect(names(plan.remove)).toEqual(days.slice(0, 2));
});

it('deletes nothing in OneDrive when the local folder is lost', () => {
  const days = Array.from({ length: 14 }, (_, index) => day(index + 1));
  expect(planUpload([], remote(days))).toEqual({ upload: [], remove: [] });
});

it('uploads a file again that is incomplete in OneDrive', () => {
  expect(names(planUpload(listed([day(1)]), remote([day(1)], 3)).upload)).toEqual([day(1)]);
});

/** Answers like Microsoft, as far as it is used here. */
let server: Server;
let directory: string;
let urls: { login: string; graph: string };
let files: Map<string, Buffer>;
let signedIn: boolean;
let refresh: number;
let revoked: boolean;
let requests: string[];
let local: Map<string, Buffer>;

beforeEach(async () => {
  files = new Map([['holiday.jpg', Buffer.from('photo')]]);
  local = new Map([[day(1), Buffer.from('first')]]);
  [signedIn, revoked, refresh, requests] = [false, false, 0, []];
  directory = mkdtempSync(join(tmpdir(), 'onedrive-'));
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const url = decodeURIComponent(request.url ?? '');
    requests.push(`${request.method} ${url}`);
    const answer = (status: number, value: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(value));
    };
    const tokens = () => {
      refresh += 1;
      return { access_token: 'access', refresh_token: `refresh-${refresh}`, expires_in: 0 };
    };
    if (url === '/login/devicecode') {
      const form = new URLSearchParams(body.toString());
      if (form.get('client_id') !== 'app') return answer(400, { error: 'unauthorized_client' });
      return answer(200, {
        device_code: 'device',
        user_code: 'ABCD',
        verification_uri: 'https://example.org',
        expires_in: 60,
        interval: 0.01,
      });
    }
    if (url === '/login/token') {
      const form = new URLSearchParams(body.toString());
      if (form.has('device_code')) {
        return signedIn ? answer(200, tokens()) : answer(400, { error: 'authorization_pending' });
      }
      const current = form.get('refresh_token') === `refresh-${refresh}`;
      return revoked || !current ? answer(400, { error: 'invalid_grant' }) : answer(200, tokens());
    }
    if (url.startsWith('/upload/')) {
      if (request.headers.authorization) return answer(401, {});
      const name = url.slice('/upload/'.length);
      const [, start, end, total] =
        /^bytes (\d+)-(\d+)\/(\d+)$/.exec(request.headers['content-range'] ?? '') ?? [];
      const before = Number(start) === 0 ? Buffer.alloc(0) : (files.get(name) ?? Buffer.alloc(0));
      if (before.length !== Number(start)) return answer(416, {});
      files.set(name, Buffer.concat([before, body]));
      return Number(end) + 1 === Number(total)
        ? answer(201, { size: files.get(name)?.length })
        : answer(202, { nextExpectedRanges: [] });
    }
    if (request.headers.authorization !== 'Bearer access') return answer(401, {});
    const [, created] = /approot:\/(.+):\/createUploadSession$/.exec(url) ?? [];
    if (created) return answer(200, { uploadUrl: `${urls.graph}/../upload/${created}` });
    if (request.method === 'DELETE') {
      files.delete(url.slice('/graph/me/drive/items/'.length));
      response.writeHead(204);
      return response.end();
    }
    // One file per page.
    const page = Number(new URL(url, urls.graph).searchParams.get('page') ?? 0);
    const all = [...files].map(([name, data]) => ({ id: name, name, size: data.length }));
    answer(200, {
      value: all.slice(page, page + 1),
      ...(page + 1 < all.length && {
        '@odata.nextLink': `${urls.graph}/me/drive/special/approot/children?page=${page + 1}`,
      }),
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  urls = { login: `${base}/login`, graph: `${base}/graph` };
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  server.close();
  rmSync(directory, { recursive: true });
  vi.restoreAllMocks();
});

const path = () => join(directory, 'cloud.json');
const open = () =>
  new Cloud(
    path(),
    { onedrive: oneDrive(urls), google: googleDrive({ login: '', api: '' }) },
    {
      list: async () =>
        parseBackups([...local].map(([name, data]) => `${data.length} ${name}`).join('\n')),
      read: async (name) => local.get(name) ?? Buffer.alloc(0),
    },
  );

async function connected() {
  const drive = open();
  await drive.connect({ provider: 'onedrive', clientId: 'app' });
  expect(drive.status()).toMatchObject({ state: 'connecting', code: { userCode: 'ABCD' } });
  signedIn = true;
  await vi.waitFor(() => expect(drive.status().files).toBe(1));
  return drive;
}

it('connects with a code and uploads the backups', async () => {
  const drive = await connected();
  expect(files.get(day(1))?.toString()).toBe('first');
  expect(drive.status()).toMatchObject({ state: 'connected', code: null, failed: false });

  // In several parts, after a restart, with the token from the last time.
  const large = Buffer.alloc(25 * 1024 * 1024, 'abc');
  local.set(day(2), large);
  const restarted = open();
  await restarted.upload();
  expect(files.get(day(2))?.equals(large)).toBe(true);
  expect(restarted.status()).toMatchObject({ files: 2, failed: false });
  expect(requests.filter((line) => line.startsWith('PUT'))).toHaveLength(4);

  await restarted.upload();
  expect(requests.filter((line) => line.startsWith('PUT'))).toHaveLength(4);
  expect(files.has('holiday.jpg')).toBe(true);
});

it('deletes old backups in OneDrive, but nothing else', async () => {
  const drive = await connected();
  for (let number = 2; number <= 16; number += 1) local.set(day(number), Buffer.from('later'));
  local.delete(day(1));
  local.delete(day(2));
  await drive.upload();
  expect([...files.keys()].toSorted()).toEqual([...local.keys(), 'holiday.jpg'].toSorted());
  expect(drive.status().files).toBe(14);
});

it('asks to sign in again when Microsoft refuses the old sign-in', async () => {
  const drive = await connected();
  revoked = true;
  await drive.upload();
  expect(drive.status()).toMatchObject({ state: 'expired', clientId: 'app', failed: true });
  expect(open().status().state).toBe('expired');
});

it('shows a failed upload and recovers', async () => {
  const drive = await connected();
  local.set(day(2), Buffer.from('second'));
  const { graph } = urls;
  urls.graph = 'http://127.0.0.1:1';
  await drive.upload();
  expect(drive.status()).toMatchObject({ state: 'connected', failed: true });
  urls.graph = graph;
  await drive.upload();
  expect(drive.status()).toMatchObject({ state: 'connected', failed: false, files: 2 });
});

it('forgets the sign-in when disconnected, also in the middle of connecting', async () => {
  const drive = await connected();
  expect(readFileSync(path(), 'utf8')).toContain('refresh-');
  drive.disconnect();
  expect(() => readFileSync(path())).toThrow();
  await drive.upload();
  signedIn = false;
  await drive.connect({ provider: 'onedrive', clientId: 'app' });
  drive.disconnect();
  signedIn = true;
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(drive.status()).toMatchObject({ state: 'off', code: null, files: 0 });
  expect(files.has(day(1))).toBe(true);

  await expect(drive.connect({ provider: 'onedrive', clientId: 'other' })).rejects.toThrow(
    'unauthorized_client',
  );
  expect(drive.status()).toMatchObject({ state: 'off', failed: true });
});

it('keeps a sign-in from version 0.10', async () => {
  await connected();
  const { provider, ...old } = JSON.parse(readFileSync(path(), 'utf8')) as Record<string, unknown>;
  expect(provider).toBe('onedrive');
  rmSync(path());
  const oldPath = join(directory, 'onedrive.json');
  writeFileSync(oldPath, JSON.stringify(old));
  local.set(day(2), Buffer.from('second'));
  const drive = open();
  await drive.upload();
  expect(drive.status()).toMatchObject({ provider: 'onedrive', state: 'connected', files: 2 });
  expect([existsSync(path()), existsSync(oldPath)]).toEqual([true, false]);
});
