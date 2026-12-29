import { z } from 'zod';
import {
  categoryFieldsSchema,
  exerciseFieldsSchema,
  planExerciseFieldsSchema,
  planFieldsSchema,
  setFieldsSchema,
  workoutExerciseFieldsSchema,
  workoutFieldsSchema,
} from './rows.ts';
import { suggestionFieldsSchema } from './suggestions.ts';

/** Raise this when an older client can no longer sync safely. */
export const SYNC_PROTOCOL = 1;
/** Changes a client sends at once. */
export const SYNC_BATCH_SIZE = 100;
/** Changes the server returns at once. Reading is much cheaper than writing. */
export const SYNC_PAGE_SIZE = 1000;

/**
 * Every synced table and the fields a client may write. Fields added to an existing table must be
 * optional, because older clients keep sending rows without them.
 */
export const syncTables = {
  categories: categoryFieldsSchema,
  exercises: exerciseFieldsSchema,
  workouts: workoutFieldsSchema,
  workoutExercises: workoutExerciseFieldsSchema,
  sets: setFieldsSchema,
  plans: planFieldsSchema,
  planExercises: planExerciseFieldsSchema,
  suggestions: suggestionFieldsSchema,
} as const;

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
