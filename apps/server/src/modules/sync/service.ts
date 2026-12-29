import { randomUUID } from 'node:crypto';
import {
  SYNC_PAGE_SIZE,
  isSyncTable,
  syncTables,
  type Mutation,
  type RowDelta,
  type SyncFields,
  type SyncRequest,
  type SyncResponse,
  type SyncTableName,
} from '@fit-track/contracts';
import { mergeFields, nextClock } from '@fit-track/sync';
import { and, asc, eq, getTableColumns, gt, inArray, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Database } from '../../db/database.ts';
import {
  categories,
  exercises,
  planExercises,
  plans,
  profiles,
  serverMeta,
  sets,
  suggestions,
  workoutExercises,
  workouts,
} from '../../db/schema.ts';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type SyncedTable = PgTable & Record<'id' | 'profileId' | 'rev' | 'clocks', PgColumn>;
type StoredRow = { id: string; profileId: string; rev: number; clocks: Record<string, string> };

const tables: Record<SyncTableName, SyncedTable> = {
  categories,
  exercises,
  workouts,
  workoutExercises,
  sets,
  plans,
  planExercises,
  suggestions,
};

export type SyncResult =
  | { kind: 'ok'; response: SyncResponse }
  | { kind: 'epoch_changed'; epoch: string }
  | { kind: 'profile_not_found' };

export function synchronizeProfile(
  db: Database,
  profileId: string,
  request: SyncRequest,
): Promise<SyncResult> {
  return db.transaction(async (tx) => {
    const [meta] = await tx.select().from(serverMeta);
    if (!meta) throw new Error('server_meta is empty');
    const epoch = meta.syncEpoch;
    if (request.epoch !== null && request.epoch !== epoch) return { kind: 'epoch_changed', epoch };

    // The lock makes revisions become visible in order, so no cursor can skip a slower writer.
    const [profile] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.id, profileId))
      .for('update');
    if (!profile) return { kind: 'profile_not_found' };

    const { rejected, rev } = await applyMutations(tx, profileId, request.mutations, profile.rev);
    if (rev !== profile.rev) {
      await tx.update(profiles).set({ rev }).where(eq(profiles.id, profileId));
    }

    const changes = await readChanges(tx, profileId, request.cursor);
    return { kind: 'ok', response: { epoch, rejected, ...changes } };
  });
}

/** Adds a row on behalf of the server. It reaches the devices with their next sync. */
export async function createRow<T extends SyncTableName>(
  db: Database,
  profileId: string,
  table: T,
  fields: SyncFields<T>,
): Promise<string> {
  const clock = nextClock(null, Date.now(), randomUUID().slice(0, 8));
  const clocks = Object.fromEntries(Object.keys(fields).map((name) => [name, clock]));
  const mutation = { id: randomUUID(), table, rowId: randomUUID(), fields, clocks };
  await db.transaction(async (tx) => {
    const [profile] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.id, profileId))
      .for('update');
    if (!profile) throw new Error('The profile no longer exists.');
    const { rejected, rev } = await applyMutations(tx, profileId, [mutation], profile.rev);
    if (rejected[0]) throw new Error(`The database refused the values: ${rejected[0].reason}`);
    await tx.update(profiles).set({ rev }).where(eq(profiles.id, profileId));
  });
  return mutation.rowId;
}

interface PendingRow {
  id: string;
  fields: Record<string, unknown>;
  clocks: Record<string, string>;
  rev: number;
  /** Mutations that led to this state. */
  mutationIds: string[];
}

/** Reads and writes each table once per batch, because single rows are slow for large imports. */
async function applyMutations(
  tx: Transaction,
  profileId: string,
  mutations: Mutation[],
  startRev: number,
) {
  const rejected: SyncResponse['rejected'] = [];
  let rev = startRev;
  for (const [name, group] of Map.groupBy(mutations, (mutation) => mutation.table)) {
    if (!isSyncTable(name)) {
      rejected.push(...group.map(({ id }) => ({ id, reason: 'unknown_table' })));
      continue;
    }
    const schema = syncTables[name];
    const table = tables[name];
    const ids = [...new Set(group.map((mutation) => mutation.rowId))];
    const stored = (await tx.select().from(table).where(inArray(table.id, ids))) as StoredRow[];
    const foreign = new Set(stored.filter((r) => r.profileId !== profileId).map((r) => r.id));
    const rows = new Map(stored.map((row) => [row.id, toDelta(name, row)]));
    const pending = new Map<string, PendingRow>();

    for (const mutation of group) {
      const reject = (reason: string) => rejected.push({ id: mutation.id, reason });
      if (!isWellFormed(mutation) || !schema.partial().safeParse(mutation.fields).success) {
        reject('invalid_fields');
        continue;
      }
      if (foreign.has(mutation.rowId)) {
        reject('foreign_row');
        continue;
      }
      const { changed, fields, clocks } = mergeFields(rows.get(mutation.rowId), mutation);
      if (!changed) continue;
      if (!schema.safeParse(fields).success) {
        reject('incomplete_row');
        continue;
      }
      const id = mutation.rowId;
      rows.set(id, { table: name, rowId: id, fields, clocks });
      const mutationIds = [...(pending.get(id)?.mutationIds ?? []), mutation.id];
      pending.set(id, { id, fields, clocks, rev: ++rev, mutationIds });
    }

    const changedRows = [...pending.values()];
    if (changedRows.length === 0 || (await tryUpsert(tx, table, profileId, changedRows))) continue;
    // One value the database refuses must not keep the others from being saved.
    for (const row of changedRows) {
      if (await tryUpsert(tx, table, profileId, [row])) continue;
      rejected.push(...row.mutationIds.map((id) => ({ id, reason: 'invalid_value' })));
    }
  }
  return { rejected, rev };
}

function isWellFormed({ fields, clocks }: Mutation): boolean {
  const names = Object.keys(fields);
  return (
    names.length === Object.keys(clocks).length &&
    names.every((name) => Object.hasOwn(clocks, name))
  );
}

/** Saves all rows or none. False if the database refuses a value. */
async function tryUpsert(
  tx: Transaction,
  table: SyncedTable,
  profileId: string,
  rows: PendingRow[],
): Promise<boolean> {
  const columns = Object.entries(getTableColumns(table)).filter(
    ([name]) => name !== 'id' && name !== 'profileId',
  );
  const update = columns.map(([name, column]) => [
    name,
    sql`excluded.${sql.identifier(column.name)}`,
  ]);
  try {
    // A savepoint, so that a failure does not end the whole transaction.
    await tx.transaction(async (savepoint) => {
      await savepoint
        .insert(table)
        .values(
          rows.map(({ id, fields, clocks, rev }) => ({ ...fields, id, profileId, clocks, rev })),
        )
        .onConflictDoUpdate({ target: table.id, set: Object.fromEntries(update) });
    });
    return true;
  } catch (error) {
    if (isDataError(error)) return false;
    throw error;
  }
}

/** PostgreSQL error classes 22 (data exception) and 23 (constraint violation). */
function isDataError(error: unknown): boolean {
  const cause = error instanceof Error && error.cause !== undefined ? error.cause : error;
  const code = (cause as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^2[23]/.test(code);
}

function toDelta(table: SyncTableName, row: StoredRow): RowDelta {
  const values = row as unknown as Record<string, unknown>;
  const names = Object.keys(syncTables[table].shape);
  return {
    table,
    rowId: row.id,
    fields: Object.fromEntries(names.map((name) => [name, values[name]])),
    clocks: row.clocks,
  };
}

async function readChanges(tx: Transaction, profileId: string, cursor: number) {
  const found: { rev: number; delta: RowDelta }[] = [];
  for (const name of Object.keys(tables) as SyncTableName[]) {
    const table = tables[name];
    const rows = await tx
      .select()
      .from(table)
      .where(and(eq(table.profileId, profileId), gt(table.rev, cursor)))
      .orderBy(asc(table.rev))
      .limit(SYNC_PAGE_SIZE + 1);
    for (const row of rows as StoredRow[]) found.push({ rev: row.rev, delta: toDelta(name, row) });
  }
  found.sort((a, b) => a.rev - b.rev);
  const page = found.slice(0, SYNC_PAGE_SIZE);
  return {
    changes: page.map((change) => change.delta),
    cursor: page.at(-1)?.rev ?? cursor,
    hasMore: found.length > page.length,
  };
}
