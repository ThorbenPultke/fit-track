import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import type { CloudStatus } from '@fit-track/contracts';
import { expired, parseBackups, type Backup } from './backups.ts';

/** Only the folder that OneDrive creates for this app, not the other files. */
const SCOPE = 'offline_access Files.ReadWrite.AppFolder';
const FOLDER = '/me/drive/special/approot';
/** OneDrive wants multiples of 320 KiB. */
const CHUNK = 32 * 320 * 1024;

interface Stored {
  clientId: string;
  /** Null when Microsoft no longer accepts the sign-in. */
  refreshToken: string | null;
  lastUpload: string | null;
  files: number;
}

interface Source {
  list: () => Promise<Backup[]>;
  read: (name: string) => Promise<Buffer>;
}

export interface OneDriveUrls {
  login: string;
  graph: string;
}

interface RemoteFile extends Backup {
  id: string;
}

/** Microsoft's sign-in was withdrawn or ran out, so only the user can help. */
class SignInError extends Error {}

/**
 * What to change in OneDrive. The same number of backups is kept as here, but counted over both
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

export class OneDrive {
  private readonly path: string;
  private readonly urls: OneDriveUrls;
  private readonly source: Source;
  private stored: Stored | null = null;
  private code: CloudStatus['code'] = null;
  private failed = false;
  private access: { token: string; until: number } | null = null;
  /** Goes up with every connect and disconnect, so that older work cannot save anything. */
  private session = 0;
  private running: Promise<void> | null = null;

  constructor(path: string, urls: OneDriveUrls, source: Source) {
    this.path = path;
    this.urls = urls;
    this.source = source;
    try {
      this.stored = JSON.parse(readFileSync(path, 'utf8')) as Stored;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  status(): CloudStatus {
    let state: CloudStatus['state'] = 'off';
    if (this.code) state = 'connecting';
    else if (this.stored) state = this.stored.refreshToken ? 'connected' : 'expired';
    return {
      state,
      clientId: this.stored?.clientId ?? null,
      code: this.code,
      lastUpload: this.stored?.lastUpload ?? null,
      files: this.stored?.files ?? 0,
      failed: this.failed,
    };
  }

  /** Asks Microsoft for a code. The user enters it in any browser, so no address is needed here. */
  async connect(clientId: string): Promise<void> {
    const session = ++this.session;
    this.code = null;
    this.failed = true;
    const answer = await this.login('devicecode', { client_id: clientId, scope: SCOPE });
    if (!answer.ok) throw new Error(`Microsoft refused to give a code: ${answer.error}`);
    if (session !== this.session) return;
    const { device_code, user_code, verification_uri, expires_in, interval } = answer.body as {
      device_code: string;
      user_code: string;
      verification_uri: string;
      expires_in: number;
      interval?: number;
    };
    const expires = Date.now() + expires_in * 1000;
    this.failed = false;
    this.code = {
      userCode: user_code,
      url: verification_uri,
      expiresAt: new Date(expires).toISOString(),
    };
    this.waitForUser(session, clientId, device_code, expires, interval ?? 5)
      .catch((error: unknown) => {
        console.error('Connecting OneDrive failed:', error);
        if (session === this.session) this.failed = true;
      })
      .finally(() => {
        if (session === this.session) this.code = null;
      });
  }

  /** Forgets the sign-in. The files in OneDrive stay. */
  disconnect() {
    this.session += 1;
    this.stored = null;
    this.code = null;
    this.access = null;
    this.failed = false;
    rmSync(this.path, { force: true });
  }

  /** Brings OneDrive up to date. Never fails, but shows the problem in the status. */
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
        console.error('Uploading to OneDrive failed:', error);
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
    const remote = await this.list(session);
    const { upload, remove } = planUpload(await this.source.list(), remote);
    // Oldest first, so that an interruption leaves no gap.
    for (const { name } of upload.toReversed()) {
      if (session !== this.session) return;
      await this.put(session, name, await this.source.read(name));
      console.log('Uploaded', name);
    }
    for (const { id } of remove) await this.graph(session, `/me/drive/items/${id}`, 'DELETE');
    const uploaded = new Set([...remote, ...upload].map(({ name }) => name));
    this.save(session, {
      files: uploaded.size - remove.length,
      ...(upload.length > 0 && { lastUpload: new Date().toISOString() }),
    });
  }

  private async list(session: number): Promise<RemoteFile[]> {
    const files: RemoteFile[] = [];
    let next: string | undefined = `${FOLDER}/children?$select=id,name,size&$top=200`;
    while (next) {
      const page = (await (await this.graph(session, next)).json()) as {
        value: { id: string; name: string; size: number }[];
        '@odata.nextLink'?: string;
      };
      for (const { id, name, size } of page.value) {
        // Other files in the folder are left alone.
        const [backup] = parseBackups(`${size} ${name}`);
        if (backup) files.push({ ...backup, id });
      }
      const link = page['@odata.nextLink'];
      if (link && !link.startsWith(`${this.urls.graph}/`)) throw new Error('Unexpected next page');
      next = link?.slice(this.urls.graph.length);
    }
    return files;
  }

  private async put(session: number, name: string, data: Buffer) {
    const created = await this.graph(session, `${FOLDER}:/${name}:/createUploadSession`, 'POST', {
      item: { '@microsoft.graph.conflictBehavior': 'replace' },
    });
    const { uploadUrl } = (await created.json()) as { uploadUrl: string };
    let size: number | undefined;
    for (let start = 0; start < data.length; start += CHUNK) {
      const part = data.subarray(start, start + CHUNK);
      // The address itself is the permission. Microsoft refuses a token here.
      const response = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'content-range': `bytes ${start}-${start + part.length - 1}/${data.length}` },
        body: new Uint8Array(part),
        signal: AbortSignal.timeout(10 * 60_000),
      });
      if (!response.ok) throw new Error(`OneDrive answered ${response.status} to an upload`);
      size = ((await response.json()) as { size?: number }).size;
    }
    if (size !== data.length) throw new Error(`${name} is incomplete in OneDrive`);
  }

  private async graph(session: number, path: string, method = 'GET', body?: object) {
    const token = await this.accessToken(session);
    const response = await fetch(this.urls.graph + path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body && { 'content-type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(60_000),
    });
    // Somebody may have deleted the file in OneDrive.
    if (response.ok || (method === 'DELETE' && response.status === 404)) return response;
    if (response.status === 401) this.access = null;
    throw new Error(`OneDrive answered ${response.status} to ${method} ${path.split('?')[0]}`);
  }

  private async accessToken(session: number): Promise<string> {
    if (this.access && this.access.until > Date.now()) return this.access.token;
    const { clientId, refreshToken } = this.stored ?? {};
    if (!clientId || !refreshToken) throw new Error('OneDrive is not connected');
    const answer = await this.login('token', {
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      scope: SCOPE,
    });
    if (!answer.ok) {
      const message = `Microsoft refused the sign-in: ${answer.error}`;
      throw answer.error === 'invalid_grant' ? new SignInError(message) : new Error(message);
    }
    return this.keep(session, clientId, answer.body as unknown as Tokens);
  }

  private async waitForUser(
    session: number,
    clientId: string,
    deviceCode: string,
    expires: number,
    interval: number,
  ) {
    let seconds = interval;
    while (session === this.session) {
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      if (session !== this.session) return;
      if (Date.now() > expires) throw new Error('Nobody entered the code');
      const answer = await this.login('token', {
        client_id: clientId,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: deviceCode,
      });
      if (session !== this.session) return;
      if (answer.ok) {
        this.stored = { clientId, refreshToken: null, lastUpload: null, files: 0 };
        this.keep(session, clientId, answer.body as unknown as Tokens);
        this.code = null;
        console.log('Connected OneDrive');
        void this.upload();
        return;
      }
      if (answer.error === 'slow_down') seconds += 5;
      else if (answer.error !== 'authorization_pending') throw new Error(answer.error);
    }
  }

  /** Microsoft hands out a new refresh token each time, and the old one runs out. */
  private keep(session: number, clientId: string, tokens: Tokens): string {
    if (session === this.session) {
      this.access = {
        token: tokens.access_token,
        until: Date.now() + (tokens.expires_in - 120) * 1000,
      };
      if (tokens.refresh_token)
        this.save(session, { clientId, refreshToken: tokens.refresh_token });
    }
    return tokens.access_token;
  }

  private save(session: number, change: Partial<Stored>) {
    if (session !== this.session || !this.stored) return;
    this.stored = { ...this.stored, ...change };
    writeFileSync(`${this.path}.new`, JSON.stringify(this.stored), { mode: 0o600, flush: true });
    renameSync(`${this.path}.new`, this.path);
  }

  private async login(path: string, form: Record<string, string>) {
    const response = await fetch(`${this.urls.login}/${path}`, {
      method: 'POST',
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await response.json()) as Record<string, unknown>;
    return { ok: response.ok, body, error: String(body['error'] ?? response.status) };
  }
}

interface Tokens {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}
