import {
  SYNC_PAGE_SIZE,
  isSyncTable,
  syncTables,
  type Mutation,
  type RowDelta,
  type SyncRequest,
  type SyncResponse,
  type SyncTableName,
} from '@fit-track/contracts';
import { mergeFields } from '@fit-track/sync';
import { and, asc, eq, gt } from 'drizzle-orm';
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

    let { rev } = profile;
    const rejected: SyncResponse['rejected'] = [];
    for (const mutation of request.mutations) {
      const result = await applyMutation(tx, profileId, mutation, rev + 1);
      if (result === 'applied') rev += 1;
      else if (result !== 'unchanged') rejected.push({ id: mutation.id, reason: result.reason });
    }
    if (rev !== profile.rev) {
      await tx.update(profiles).set({ rev }).where(eq(profiles.id, profileId));
    }

    const changes = await readChanges(tx, profileId, request.cursor);
    return { kind: 'ok', response: { epoch, rejected, ...changes } };
  });
}

type MutationResult = 'applied' | 'unchanged' | { reason: string };

async function applyMutation(
  tx: Transaction,
  profileId: string,
  mutation: Mutation,
  rev: number,
): Promise<MutationResult> {
  if (!isSyncTable(mutation.table)) return { reason: 'unknown_table' };
  const schema = syncTables[mutation.table];
  const names = Object.keys(mutation.fields);
  const clocksMatch =
    names.length === Object.keys(mutation.clocks).length &&
    names.every((name) => Object.hasOwn(mutation.clocks, name));
  if (!clocksMatch || !schema.partial().safeParse(mutation.fields).success) {
    return { reason: 'invalid_fields' };
  }

  const table = tables[mutation.table];
  const [stored] = await tx.select().from(table).where(eq(table.id, mutation.rowId));
  const existing = stored as StoredRow | undefined;
  if (existing && existing.profileId !== profileId) return { reason: 'foreign_row' };

  const merged = mergeFields(existing && toDelta(mutation.table, existing), mutation);
  if (!merged.changed) return 'unchanged';
  if (!schema.safeParse(merged.fields).success) return { reason: 'incomplete_row' };

  const values = { ...merged.fields, clocks: merged.clocks, rev };
  try {
    // A savepoint keeps one value the database refuses from failing the whole batch.
    await tx.transaction(async (savepoint) => {
      await savepoint
        .insert(table)
        .values({ ...values, id: mutation.rowId, profileId })
        .onConflictDoUpdate({ target: table.id, set: values });
    });
    return 'applied';
  } catch (error) {
    if (isDataError(error)) return { reason: 'invalid_value' };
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
