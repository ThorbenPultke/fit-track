import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CloudConnect, CloudProvider, CloudStatus } from '@fit-track/contracts';
import { expired, parseBackups, type Backup } from './backups.ts';

/** Both services accept this: Microsoft wants multiples of 320 KiB, Google of 256 KiB. */
const CHUNK = 10 * 1024 * 1024;

interface Stored {
  provider: CloudProvider;
  clientId: string;
  /** Only Google has one. */
  clientSecret?: string | undefined;
  /** Null when the sign-in is no longer accepted. */
  refreshToken: string | null;
  lastUpload: string | null;
  files: number;
}

interface Source {
  list: () => Promise<Backup[]>;
  read: (name: string) => Promise<Buffer>;
}

export interface RemoteFile extends Backup {
  id: string;
}

/** Sends a signed-in request and fails unless it succeeds. */
export type Call = (method: string, url: string, body?: object) => Promise<Response>;

/** The files of one service during one upload. */
export interface CloudFiles {
  list(): Promise<RemoteFile[]>;
  /** Returns the size that arrived. */
  put(name: string, data: Buffer, replaces: string | undefined): Promise<number>;
  remove(id: string): Promise<void>;
}

export interface CloudService {
  name: string;
  deviceUrl: string;
  tokenUrl: string;
  scope: string;
  open(call: Call): CloudFiles;
}

export type CloudServices = Record<CloudProvider, CloudService>;

/** Picks out the backups. Other files are left alone. */
export function remoteBackups(files: { id: string; name: string; size?: number | string }[]) {
  return files.flatMap(({ id, name, size }): RemoteFile[] => {
    const [backup] = parseBackups(`${size} ${name}`);
    return backup ? [{ ...backup, id }] : [];
  });
}

/**
 * Sends a file in parts. The address itself is the permission, so there is no token: Microsoft
 * even refuses one here.
 */
export async function putParts(url: string, data: Buffer): Promise<number> {
  let start = 0;
  while (start < data.length) {
    const part = data.subarray(start, start + CHUNK);
    const response = await fetch(url, {
      method: 'PUT',
      headers: { 'content-range': `bytes ${start}-${start + part.length - 1}/${data.length}` },
      body: new Uint8Array(part),
      redirect: 'manual',
      signal: AbortSignal.timeout(10 * 60_000),
    });
    if (response.status === 308) {
      // Google wants more, and says how much it has kept.
      const [, last] = /^bytes=0-(\d+)$/.exec(response.headers.get('range') ?? '') ?? [];
      if (!last || Number(last) < start) throw new Error('The upload does not move on');
      start = Number(last) + 1;
      continue;
    }
    if (!response.ok) throw new Error(`An upload was answered with ${response.status}`);
    const { size } = (await response.json()) as { size?: number | string };
    start += part.length;
    if (start >= data.length) return Number(size);
  }
  throw new Error('The upload was not completed');
}

/** The sign-in was withdrawn or ran out, so only the user can help. */
class SignInError extends Error {}

/**
 * What to change in the cloud. The same number of backups is kept as here, but counted over both
 * places: if the local folder is lost, nothing is deleted.
 */
export function planUpload(local: Backup[], remote: RemoteFile[]) {
  const complete = remote.filter(({ name, bytes }) =>
    local.every((file) => file.name !== name || file.bytes === bytes),
  );
  const stored = new Set(complete.map(({ name }) => name));
  const missing = local.filter(({ name }) => !stored.has(name));
  const all = [...complete, ...missing].toSorted((a, b) => (a.at < b.at ? 1 : -1));
  const old = new Set(expired(all).map(({ name }) => name));
  return {
    upload: missing.filter(({ name }) => !old.has(name)),
    remove: complete.filter(({ name }) => old.has(name)),
  };
}

/** Copies the backups to OneDrive or Google Drive, whichever the user has connected. */
export class Cloud {
  private readonly path: string;
  /** Where version 0.10 kept the sign-in, which was always for OneDrive. */
  private readonly oldPath: string;
  private readonly services: CloudServices;
  private readonly source: Source;
  private stored: Stored | null = null;
  private code: CloudStatus['code'] = null;
  /** The service of the latest attempt to connect. */
  private attempt: CloudProvider | null = null;
  private failed = false;
  private access: { token: string; until: number } | null = null;
  /** Goes up with every connect and disconnect, so that older work cannot save anything. */
  private session = 0;
  private running: Promise<void> | null = null;

  constructor(path: string, services: CloudServices, source: Source) {
    this.path = path;
    this.oldPath = join(dirname(path), 'onedrive.json');
    this.services = services;
    this.source = source;
    const old = read(this.oldPath);
    this.stored = read(path) ?? (old && { ...old, provider: 'onedrive' });
  }

  status(): CloudStatus {
    let state: CloudStatus['state'] = 'off';
    if (this.code) state = 'connecting';
    else if (this.stored) state = this.stored.refreshToken ? 'connected' : 'expired';
    return {
      provider: this.code ? this.attempt : (this.stored?.provider ?? this.attempt),
      state,
      clientId: this.stored?.clientId ?? null,
      code: this.code,
      lastUpload: this.stored?.lastUpload ?? null,
      files: this.stored?.files ?? 0,
      failed: this.failed,
    };
  }

  /** Asks for a code. The user enters it in any browser, so no address is needed here. */
  async connect(request: CloudConnect): Promise<void> {
    const session = ++this.session;
    const { provider, clientId } = request;
    const { name, deviceUrl, scope } = this.services[provider];
    this.attempt = provider;
    this.code = null;
    this.failed = true;
    let clientSecret = 'clientSecret' in request ? request.clientSecret : undefined;
    // Google shows the secret only once, so signing in again works without it.
    if (this.stored?.clientId === clientId) clientSecret ??= this.stored.clientSecret;
    const answer = await login(deviceUrl, { client_id: clientId, scope });
    if (!answer.ok) throw new Error(`${name} refused to give a code: ${answer.error}`);
    if (session !== this.session) return;
    const { device_code, user_code, expires_in, interval, ...body } = answer.body as {
      device_code: string;
      user_code: string;
      verification_uri?: string;
      /** What Google calls it. */
      verification_url?: string;
      expires_in: number;
      interval?: number;
    };
    const expires = Date.now() + expires_in * 1000;
    this.failed = false;
    this.code = {
      userCode: user_code,
      url: body.verification_uri ?? body.verification_url ?? '',
      expiresAt: new Date(expires).toISOString(),
    };
    this.waitForUser(
      session,
      { provider, clientId, clientSecret },
      device_code,
      expires,
      interval ?? 5,
    )
      .catch((error: unknown) => {
        console.error(`Connecting ${name} failed:`, error);
        if (session === this.session) this.failed = true;
      })
      .finally(() => {
        if (session === this.session) this.code = null;
      });
  }

  /** Forgets the sign-in. The uploaded files stay. */
  disconnect() {
    this.session += 1;
    this.stored = null;
    this.code = null;
    this.attempt = null;
    this.access = null;
    this.failed = false;
    rmSync(this.path, { force: true });
    rmSync(this.oldPath, { force: true });
  }

  /** Brings the cloud up to date. Never fails, but shows the problem in the status. */
  async upload(): Promise<void> {
    if (!this.stored?.refreshToken) return;
    // A backup made meanwhile needs another round.
    while (this.running) await this.running;
    const session = this.session;
    this.running = this.transfer(session)
      .then(() => {
        if (session === this.session) this.failed = false;
      })
      .catch((error: unknown) => {
        console.error('Uploading the backups failed:', error);
        if (session !== this.session) return;
        this.failed = true;
        if (error instanceof SignInError) this.save(session, { refreshToken: null });
      })
      .finally(() => {
        this.running = null;
      });
    await this.running;
  }

  private async transfer(session: number) {
    if (!this.stored) return;
    const service = this.services[this.stored.provider];
    const files = service.open((method, url, body) => this.call(session, method, url, body));
    const remote = await files.list();
    const { upload, remove } = planUpload(await this.source.list(), remote);
    // Oldest first, so that an interruption leaves no gap.
    for (const { name } of upload.toReversed()) {
      if (session !== this.session) return;
      const data = await this.source.read(name);
      const size = await files.put(name, data, remote.find((file) => file.name === name)?.id);
      if (size !== data.length) throw new Error(`${name} is incomplete in ${service.name}`);
      console.log(`Uploaded ${name} to ${service.name}`);
    }
    for (const { id } of remove) await files.remove(id);
    const uploaded = new Set([...remote, ...upload].map(({ name }) => name));
    this.save(session, {
      files: uploaded.size - remove.length,
      ...(upload.length > 0 && { lastUpload: new Date().toISOString() }),
    });
  }

  private async call(session: number, method: string, url: string, body?: object) {
    const token = await this.accessToken(session);
    // Meanwhile another service may be connected, which must not get this token.
    if (session !== this.session) throw new Error('The connection was changed');
    const response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body && { 'content-type': 'application/json; charset=UTF-8' }),
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(60_000),
    });
    // Somebody may have deleted the file in the cloud.
    if (response.ok || (method === 'DELETE' && response.status === 404)) return response;
    if (response.status === 401) this.access = null;
    // Says for example that the Drive API is not turned on.
    const reason = (await response.text().catch(() => '')).slice(0, 500);
    throw new Error(
      `${method} ${url.split('?')[0]} was answered with ${response.status} ${reason}`,
    );
  }

  private async accessToken(session: number): Promise<string> {
    if (this.access && this.access.until > Date.now()) return this.access.token;
    const { stored } = this;
    if (!stored?.refreshToken) throw new Error('Nothing is connected');
    const { name, tokenUrl, scope } = this.services[stored.provider];
    const answer = await login(tokenUrl, {
      ...credentials(stored),
      grant_type: 'refresh_token',
      refresh_token: stored.refreshToken,
      scope,
    });
    if (!answer.ok) {
      const message = `${name} refused the sign-in: ${answer.error}`;
      throw answer.error === 'invalid_grant' ? new SignInError(message) : new Error(message);
    }
    return this.keep(session, answer.body as unknown as Tokens);
  }

  private async waitForUser(
    session: number,
    app: Pick<Stored, 'provider' | 'clientId' | 'clientSecret'>,
    deviceCode: string,
    expires: number,
    interval: number,
  ) {
    const { name, tokenUrl } = this.services[app.provider];
    let seconds = interval;
    while (session === this.session) {
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      if (session !== this.session) return;
      if (Date.now() > expires) throw new Error('Nobody entered the code');
      const answer = await login(tokenUrl, {
        ...credentials(app),
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: deviceCode,
      });
      if (session !== this.session) return;
      if (answer.ok) {
        this.stored = { ...app, refreshToken: null, lastUpload: null, files: 0 };
        this.keep(session, answer.body as unknown as Tokens);
        this.code = null;
        console.log('Connected', name);
        void this.upload();
        return;
      }
      if (answer.error === 'slow_down') seconds += 5;
      else if (answer.error !== 'authorization_pending') throw new Error(answer.error);
    }
  }

  /** Microsoft hands out a new refresh token each time, and the old one runs out. Google does not. */
  private keep(session: number, tokens: Tokens): string {
    if (session === this.session) {
      this.access = {
        token: tokens.access_token,
        until: Date.now() + (tokens.expires_in - 120) * 1000,
      };
      if (tokens.refresh_token) this.save(session, { refreshToken: tokens.refresh_token });
    }
    return tokens.access_token;
  }

  private save(session: number, change: Partial<Stored>) {
    if (session !== this.session || !this.stored) return;
    this.stored = { ...this.stored, ...change };
    writeFileSync(`${this.path}.new`, JSON.stringify(this.stored), { mode: 0o600, flush: true });
    renameSync(`${this.path}.new`, this.path);
    rmSync(this.oldPath, { force: true });
  }
}

function read(path: string): Stored | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Stored;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return null;
  }
}

const credentials = (app: Pick<Stored, 'clientId' | 'clientSecret'>) => ({
  client_id: app.clientId,
  ...(app.clientSecret && { client_secret: app.clientSecret }),
});

async function login(url: string, form: Record<string, string>) {
  const response = await fetch(url, {
    method: 'POST',
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await response.json()) as Record<string, unknown>;
  return { ok: response.ok, body, error: String(body['error'] ?? response.status) };
}

interface Tokens {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}
