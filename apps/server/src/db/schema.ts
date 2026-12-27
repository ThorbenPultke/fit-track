import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  customType,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/** Timestamp that is an ISO string in code, exactly as clients send it. */
const instant = customType<{ data: string; driverData: string }>({
  dataType: () => 'timestamp with time zone',
  fromDriver: (value) => new Date(value).toISOString(),
});

/** Single row. Must get a new `syncEpoch` whenever the database is restored from a backup. */
export const serverMeta = pgTable(
  'server_meta',
  {
    id: smallint().primaryKey().default(1),
    syncEpoch: uuid('sync_epoch').notNull().defaultRandom(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('server_meta_single_row', sql`${table.id} = 1`)],
);

export const profiles = pgTable('profiles', {
  id: uuid().primaryKey(),
  name: text().notNull(),
  /** Revision of the latest synced change in this profile. */
  rev: bigint({ mode: 'number' }).notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Columns that every synced table needs. */
const syncColumns = () => ({
  id: uuid().primaryKey(),
  profileId: uuid('profile_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  rev: bigint({ mode: 'number' }).notNull(),
  clocks: jsonb().$type<Record<string, string>>().notNull(),
  deletedAt: instant('deleted_at'),
});

export const workouts = pgTable(
  'workouts',
  {
    ...syncColumns(),
    name: text().notNull(),
    note: text().notNull(),
    startedAt: instant('started_at').notNull(),
    endedAt: instant('ended_at'),
  },
  (table) => [index('workouts_profile_rev').on(table.profileId, table.rev)],
);
