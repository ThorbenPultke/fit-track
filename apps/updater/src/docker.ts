import { request } from 'node:http';

export interface Container {
  Id: string;
  Name: string;
  Image: string;
  RestartCount: number;
  State: { Status: string; Running: boolean; Health?: { Status: string } };
  Config: ContainerConfig;
  HostConfig: Record<string, unknown>;
  NetworkSettings: { Networks: Record<string, Endpoint> };
}

export interface ContainerConfig extends Record<string, unknown> {
  Image: string;
  Hostname?: string;
  Env?: string[] | null;
  Labels?: Record<string, string> | null;
}

export interface Endpoint {
  Aliases?: string[] | null;
  DriverOpts?: Record<string, string> | null;
  [key: string]: unknown;
}

export interface Image {
  Id: string;
  Config: Partial<ContainerConfig> | null;
}

export class DockerError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The few calls of the Docker Engine API that the updater needs. */
export class Docker {
  private readonly socketPath: string;

  constructor(socketPath = '/var/run/docker.sock') {
    this.socketPath = socketPath;
  }

  inspect = (id: string) => this.json<Container>('GET', `/containers/${id}/json`);
  image = (ref: string) => this.json<Image>('GET', `/images/${ref}/json`);
  start = (id: string) => this.call('POST', `/containers/${id}/start`);
  stop = (id: string) => this.call('POST', `/containers/${id}/stop?t=20`);
  rename = (id: string, name: string) => this.call('POST', `/containers/${id}/rename?name=${name}`);
  remove = (id: string) => this.call('DELETE', `/containers/${id}?force=true`);
  removeImage = (id: string) => this.call('DELETE', `/images/${id}`);
  create = (name: string, spec: object) =>
    this.json<{ Id: string }>('POST', `/containers/create?name=${name}`, spec);

  /** Containers of one Compose service, running or not. */
  async find(project: string, service: string): Promise<{ Id: string; Names: string[] }[]> {
    const label = [
      `com.docker.compose.project=${project}`,
      `com.docker.compose.service=${service}`,
      'com.docker.compose.oneoff=False',
    ];
    const filters = encodeURIComponent(JSON.stringify({ label }));
    return this.json('GET', `/containers/json?all=true&filters=${filters}`);
  }

  async byName(name: string): Promise<Container | null> {
    try {
      return await this.inspect(name);
    } catch (error) {
      if (error instanceof DockerError && error.status === 404) return null;
      throw error;
    }
  }

  /** Pulls an image by digest, such as ghcr.io/owner/name@sha256:…, and returns its id. */
  async pull(reference: string): Promise<string> {
    const [name = '', digest = ''] = reference.split('@');
    const query = `fromImage=${encodeURIComponent(name)}&tag=${encodeURIComponent(digest)}`;
    const output = await this.call('POST', `/images/create?${query}`);
    // Problems during the download arrive inside a successful response.
    for (const line of output.toString().split('\n').filter(Boolean)) {
      const { error } = JSON.parse(line) as { error?: string };
      if (error) throw new Error(`Cannot pull ${reference}: ${error}`);
    }
    return (await this.image(reference)).Id;
  }

  tag(id: string, reference: string) {
    const colon = reference.lastIndexOf(':');
    const repo = encodeURIComponent(reference.slice(0, colon));
    return this.call('POST', `/images/${id}/tag?repo=${repo}&tag=${reference.slice(colon + 1)}`);
  }

  /** Runs a command in a container and returns what it printed. */
  async exec(id: string, command: string[]): Promise<string> {
    return (await this.execRaw(id, command)).toString();
  }

  async execRaw(id: string, command: string[]): Promise<Buffer> {
    const { Id } = await this.json<{ Id: string }>('POST', `/containers/${id}/exec`, {
      AttachStdout: true,
      AttachStderr: true,
      Cmd: command,
    });
    const raw = await this.call('POST', `/exec/${Id}/start`, { Detach: false, Tty: false });
    const output = demultiplex(raw);
    const { ExitCode } = await this.json<{ ExitCode: number }>('GET', `/exec/${Id}/json`);
    if (ExitCode !== 0)
      throw new Error(`Command failed with ${ExitCode}: ${output.stderr.toString().trim()}`);
    return output.stdout;
  }

  private async json<T>(method: string, path: string, body?: object): Promise<T> {
    return JSON.parse((await this.call(method, path, body)).toString()) as T;
  }

  private call(method: string, path: string, body?: object): Promise<Buffer> {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const call = request(
        {
          socketPath: this.socketPath,
          method,
          path,
          headers: payload
            ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }
            : {},
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('error', reject);
          response.on('end', () => {
            const data = Buffer.concat(chunks);
            const status = response.statusCode ?? 0;
            // 304: the container already is in the wanted state.
            if (status < 400) resolve(data);
            else reject(new DockerError(status, `${method} ${path}: ${data.toString().trim()}`));
          });
        },
      );
      call.on('error', reject);
      call.end(payload);
    });
  }
}

/** Docker sends both output streams in one, in frames with an eight-byte header. */
export function demultiplex(raw: Buffer): { stdout: Buffer; stderr: Buffer } {
  const parts: Buffer[][] = [[], []];
  for (let offset = 0; offset + 8 <= raw.length;) {
    const length = raw.readUInt32BE(offset + 4);
    parts[raw[offset] === 2 ? 1 : 0]?.push(raw.subarray(offset + 8, offset + 8 + length));
    offset += 8 + length;
  }
  const [stdout = [], stderr = []] = parts;
  return { stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr) };
}
