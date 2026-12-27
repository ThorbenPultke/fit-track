import { expect, it } from 'vitest';
import { backupName, expired, parseBackups } from './backups.ts';
import { withNewImage } from './container-spec.ts';
import { demultiplex, type Container, type Image } from './docker.ts';
import { isNewer, manifestSchema } from './releases.ts';

const digest = `sha256:${'a'.repeat(64)}`;
const prefix = 'ghcr.io/owner/fit-track';
const manifest = {
  schema: 1,
  version: '1.2.0',
  compose: 1,
  images: {
    server: `${prefix}-server@${digest}`,
    web: `${prefix}-web@${digest}`,
    updater: `${prefix}-updater@${digest}`,
  },
};

it('compares versions by number', () => {
  expect(isNewer('0.10.0', '0.9.9')).toBe(true);
  expect(isNewer('1.0.0', '1.0.0')).toBe(false);
  expect(isNewer('0.9.9', '1.0.0')).toBe(false);
  expect(isNewer('1.0.0', 'dev')).toBe(false);
});

it.each([
  ['another owner', `ghcr.io/other/fit-track-server@${digest}`],
  ['a tag instead of a digest', `${prefix}-server:latest`],
  ['another image of this project', `${prefix}-web@${digest}`],
])('refuses %s', (_name, server) => {
  const schema = manifestSchema(prefix);
  expect(schema.safeParse(manifest).success).toBe(true);
  const changed = { ...manifest, images: { ...manifest.images, server } };
  expect(schema.safeParse(changed).success).toBe(false);
});

it('keeps two weeks of daily backups and every manual one', () => {
  const names = Array.from({ length: 20 }, (_, day) => {
    const date = new Date(Date.UTC(2026, 0, day + 1, 3));
    return [backupName('daily', date), backupName('manual', date)];
  }).flat();
  const backups = parseBackups([...names.map((name) => `10 ${name}`), '5 other.dump'].join('\n'));
  expect(backups).toHaveLength(40);
  expect(backups[0]?.at).toBe('2026-01-20T03:00:00Z');
  expect(expired(backups).map(({ name }) => name)).toEqual(
    [6, 5, 4, 3, 2, 1].map((day) => `fit-track-daily-2026010${day}T030000Z.dump`),
  );
});

it('separates the output streams of a command', () => {
  const frame = (stream: number, text: string) => {
    const header = Buffer.alloc(8);
    header[0] = stream;
    header.writeUInt32BE(Buffer.byteLength(text), 4);
    return Buffer.concat([header, Buffer.from(text)]);
  };
  const raw = Buffer.concat([frame(1, 'one '), frame(2, 'problem'), frame(1, 'zwei ü')]);
  const { stdout, stderr } = demultiplex(raw);
  expect([stdout.toString(), stderr.toString()]).toEqual(['one zwei ü', 'problem']);
});

it('takes over the settings of a container but not those of its old image', () => {
  const image: Image = {
    Id: 'old',
    Config: { Env: ['APP_VERSION=1.0.0'], Labels: { version: '1.0.0' }, Cmd: ['node', 'old.ts'] },
  };
  const container = {
    Id: 'abcdef123456',
    Image: 'old',
    Config: {
      Image: `${prefix}-server:latest`,
      Hostname: 'abcdef',
      Env: ['PGHOST=db', 'APP_VERSION=1.0.0'],
      Labels: { version: '1.0.0', 'com.docker.compose.service': 'api' },
      Cmd: ['node', 'old.ts'],
    },
    HostConfig: { NetworkMode: 'net' },
    NetworkSettings: { Networks: { net: { Aliases: ['api', 'abcdef'], IPAddress: '10.0.0.2' } } },
  } as unknown as Container;
  expect(withNewImage(container, image, 'new')).toEqual({
    Image: `${prefix}-server:latest`,
    Env: ['PGHOST=db'],
    Labels: { 'com.docker.compose.service': 'api', 'com.docker.compose.image': 'new' },
    HostConfig: { NetworkMode: 'net' },
    NetworkingConfig: { EndpointsConfig: { net: { Aliases: ['api'], DriverOpts: null } } },
  });
});
