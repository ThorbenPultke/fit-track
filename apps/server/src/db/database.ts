import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import type { Config } from '../config.ts';
import * as schema from './schema.ts';

const migrationsFolder = fileURLToPath(new URL('../../migrations', import.meta.url));

export function openDatabase(config: Config) {
  const client = postgres({
    host: config.PGHOST,
    port: config.PGPORT,
    database: config.PGDATABASE,
    username: config.PGUSER,
    password: config.PGPASSWORD,
    connect_timeout: 3,
    onnotice: () => undefined,
  });
  const db = drizzle(client, { schema });

  return {
    db,
    migrate: () => migrate(db, { migrationsFolder }),
    ping: async () => {
      await db.execute(sql`select 1`);
    },
    close: () => client.end({ timeout: 5 }),
  };
}

export type Database = ReturnType<typeof openDatabase>['db'];
