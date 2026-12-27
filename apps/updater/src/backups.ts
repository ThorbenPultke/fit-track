import type { Docker } from './docker.ts';

export const backupKinds = ['daily', 'update', 'manual', 'restore'] as const;
export type BackupKind = (typeof backupKinds)[number];

export interface Backup {
  name: string;
  kind: BackupKind;
  at: string;
  bytes: number;
}

/** How many to keep. Backups made by hand are never deleted. */
const KEEP: Record<BackupKind, number> = { daily: 14, update: 5, restore: 5, manual: Infinity };

const PATTERN = /^fit-track-(daily|update|manual|restore)-(\d{8}T\d{6})Z\.dump$/;

export function backupName(kind: BackupKind, now: Date): string {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '');
  return `fit-track-${kind}-${stamp}Z.dump`;
}

/** Reads lines such as "1234 fit-track-daily-20261227T030000Z.dump". Newest first. */
export function parseBackups(listing: string): Backup[] {
  return listing
    .split('\n')
    .flatMap((line) => {
      const [bytes, name = ''] = line.trim().split(' ');
      const [, kind, stamp] = PATTERN.exec(name) ?? [];
      if (!kind || !stamp) return [];
      const at = stamp.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/, '$1-$2-$3T$4:$5:$6Z');
      return [{ name, kind: kind as BackupKind, at, bytes: Number(bytes) }];
    })
    .toSorted((a, b) => (a.at < b.at ? 1 : -1));
}

export function expired(backups: Backup[]): Backup[] {
  return backupKinds.flatMap((kind) =>
    backups.filter((backup) => backup.kind === kind).slice(KEEP[kind]),
  );
}

/**
 * Everything runs inside the database container, so its tools always fit the server version.
 * The folder /backups there is a folder on the host.
 */
export class Backups {
  private readonly docker: Docker;
  private readonly database: () => Promise<string>;

  constructor(docker: Docker, database: () => Promise<string>) {
    this.docker = docker;
    this.database = database;
  }

  async list(): Promise<Backup[]> {
    const listing =
      'cd /backups && for f in *.dump; do [ -f "$f" ] && stat -c "%s %n" "$f"; done; :';
    return parseBackups(await this.run(listing));
  }

  async read(name: string): Promise<Buffer> {
    if (!PATTERN.test(name)) throw new Error(`Not a backup: ${name}`);
    return this.docker.execRaw(await this.database(), ['cat', `/backups/${name}`]);
  }

  /** The name only appears once the backup is complete and readable. */
  async create(kind: BackupKind): Promise<string> {
    const name = backupName(kind, new Date());
    await this.run(
      `set -e; umask 077; cd /backups
       pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f "$1.part"
       pg_restore -l "$1.part" | grep -q "TABLE DATA public profiles"
       chown "$(stat -c %u:%g .)" "$1.part"
       mv "$1.part" "$1"; sync "$1"`,
      name,
    );
    for (const old of expired(await this.list())) await this.run('rm -- "/backups/$1"', old.name);
    return name;
  }

  /**
   * Replaces the database. The backup is first restored under another name, so a damaged file
   * or a power cut leaves everything as it was. The new sync epoch makes all devices send their data again.
   */
  async restore(name: string): Promise<void> {
    if (!PATTERN.test(name)) throw new Error(`Not a backup: ${name}`);
    await this.run(
      `set -e; cd /backups; test -f "$1"; new="\${POSTGRES_DB}_restore"
       old="\${POSTGRES_DB}_replaced"
       dropdb -U "$POSTGRES_USER" --if-exists --force "$new"
       dropdb -U "$POSTGRES_USER" --if-exists --force "$old"
       createdb -U "$POSTGRES_USER" "$new"
       pg_restore -U "$POSTGRES_USER" -d "$new" --exit-on-error "$1"
       psql -U "$POSTGRES_USER" -d "$new" -v ON_ERROR_STOP=1 -qc "UPDATE server_meta SET sync_epoch = gen_random_uuid()"
       psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -qc "
         SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$POSTGRES_DB';" >/dev/null
       psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -qc "BEGIN;
         ALTER DATABASE \\"$POSTGRES_DB\\" RENAME TO \\"$old\\";
         ALTER DATABASE \\"$new\\" RENAME TO \\"$POSTGRES_DB\\"; COMMIT;"
       dropdb -U "$POSTGRES_USER" --force "$old"`,
      name,
    );
  }

  private async run(script: string, argument = ''): Promise<string> {
    return this.docker.exec(await this.database(), ['sh', '-c', script, 'sh', argument]);
  }
}
