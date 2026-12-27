import { z } from 'zod';

/** Raise this when an older client can no longer sync safely. */
export const SYNC_PROTOCOL = 1;
export const SYNC_BATCH_SIZE = 100;

const instant = z.iso.datetime({ precision: 3 });
const text = (max: number) => z.string().max(max);

export const workoutFieldsSchema = z.strictObject({
  name: text(120),
  note: text(5000),
  startedAt: instant,
  endedAt: instant.nullable(),
  deletedAt: instant.nullable(),
});

export type WorkoutFields = z.infer<typeof workoutFieldsSchema>;

/** Every synced table and the fields a client may write. */
export const syncTables = { workouts: workoutFieldsSchema } as const;

export type SyncTableName = keyof typeof syncTables;
export type SyncFields<T extends SyncTableName> = z.infer<(typeof syncTables)[T]>;

export function isSyncTable(name: string): name is SyncTableName {
  return Object.hasOwn(syncTables, name);
}

/** Hybrid logical clock: milliseconds, counter, device. Sorts correctly as plain text. */
export const clockSchema = z.string().regex(/^\d{15}-[0-9a-f]{4}-[0-9a-f]{8}$/);

/** Some fields of a row, each with the clock of its last change. */
export const rowDeltaSchema = z.object({
  table: z.string(),
  rowId: z.uuid(),
  fields: z.record(z.string(), z.unknown()),
  clocks: z.record(z.string(), clockSchema),
});

export type RowDelta = z.infer<typeof rowDeltaSchema>;

export const mutationSchema = rowDeltaSchema.extend({ id: z.uuid() });

export type Mutation = z.infer<typeof mutationSchema>;

export const syncRequestSchema = z.object({
  protocol: z.literal(SYNC_PROTOCOL),
  epoch: z.uuid().nullable(),
  cursor: z.number().int().nonnegative(),
  mutations: z.array(mutationSchema).max(SYNC_BATCH_SIZE),
});

export type SyncRequest = z.infer<typeof syncRequestSchema>;

export const syncResponseSchema = z.object({
  epoch: z.uuid(),
  cursor: z.number().int().nonnegative(),
  hasMore: z.boolean(),
  rejected: z.array(z.object({ id: z.uuid(), reason: z.string() })),
  changes: z.array(rowDeltaSchema),
});

export type SyncResponse = z.infer<typeof syncResponseSchema>;

export const epochChangedSchema = z.object({ code: z.literal('epoch_changed'), epoch: z.uuid() });
export const apiErrorSchema = z.object({ code: z.string() });
