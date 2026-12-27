import { sql } from 'drizzle-orm';
import { check, pgTable, smallint, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Single row. Clients compare `syncEpoch` to notice that the database was restored. */
export const serverMeta = pgTable(
  'server_meta',
  {
    id: smallint().primaryKey().default(1),
    syncEpoch: uuid('sync_epoch').notNull().defaultRandom(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('server_meta_single_row', sql`${table.id} = 1`)],
);
