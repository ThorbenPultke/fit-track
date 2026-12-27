import { z } from 'zod';

/** Raise this when an older client can no longer sync safely. */
export const SYNC_PROTOCOL = 1;
/** Changes a client sends at once. */
export const SYNC_BATCH_SIZE = 100;
/** Changes the server returns at once. Reading is much cheaper than writing. */
export const SYNC_PAGE_SIZE = 1000;

const instant = z.iso.datetime({ precision: 3 });
const text = (max: number) => z.string().max(max);
const grams = z.number().int().min(0).max(1_000_000);

export const workoutFieldsSchema = z.strictObject({
  name: text(120),
  note: text(5000),
  startedAt: instant,
  endedAt: instant.nullable(),
  /** Grams. Added after the first release, so rows from older clients may lack it. */
  bodyWeight: grams.nullable().optional(),
  /** The plan it was started from. The workout is a copy, so later plan edits do not change it. */
  planId: z.uuid().nullable().optional(),
  deletedAt: instant.nullable(),
});

export type WorkoutFields = z.infer<typeof workoutFieldsSchema>;

export const categoryFieldsSchema = z.strictObject({
  name: text(60),
  deletedAt: instant.nullable(),
});

export type CategoryFields = z.infer<typeof categoryFieldsSchema>;

export const metrics = ['weight', 'reps', 'duration', 'distance', 'kcal'] as const;
export type Metric = (typeof metrics)[number];

export const loadModes = ['external', 'bodyweight', 'bodyweight_plus', 'assisted'] as const;
export type LoadMode = (typeof loadModes)[number];

export const exerciseFieldsSchema = z.strictObject({
  name: text(120),
  categoryId: z.uuid().nullable(),
  /** What a set of this exercise records. */
  metrics: z.array(z.enum(metrics)).min(1).max(metrics.length),
  /** How weight and body weight add up to the load. */
  loadMode: z.enum(loadModes),
  note: text(5000),
  /** Null uses the default, 0 switches the rest timer off. */
  restSeconds: z.number().int().min(0).max(3600).nullable(),
  deletedAt: instant.nullable(),
});

export type ExerciseFields = z.infer<typeof exerciseFieldsSchema>;

export const workoutExerciseFieldsSchema = z.strictObject({
  workoutId: z.uuid(),
  exerciseId: z.uuid(),
  position: z.number(),
  note: text(5000),
  /** For example "8–10 reps", copied from the plan. */
  target: text(120).optional().nullable(),
  /** Neighbouring exercises with the same id are done as a superset. */
  supersetId: z.uuid().nullable().optional(),
  deletedAt: instant.nullable(),
});

export type WorkoutExerciseFields = z.infer<typeof workoutExerciseFieldsSchema>;

export const setKinds = ['warmup', 'working', 'drop'] as const;
export type SetKind = (typeof setKinds)[number];

export const setFieldsSchema = z.strictObject({
  workoutExerciseId: z.uuid(),
  position: z.number(),
  kind: z.enum(setKinds),
  /** Grams. */
  weight: grams.nullable(),
  reps: z.number().int().min(0).max(10_000).nullable(),
  /** Seconds. */
  duration: z.number().int().min(0).max(359_999).nullable(),
  /** Metres. */
  distance: z.number().int().min(0).max(1_000_000).nullable(),
  kcal: z.number().int().min(0).max(20_000).nullable(),
  note: text(1000),
  /** Null while the values are only a suggestion. Such sets never count. */
  completedAt: instant.nullable(),
  deletedAt: instant.nullable(),
});

export type SetFields = z.infer<typeof setFieldsSchema>;

export const prefills = ['latest', 'plan'] as const;
export type Prefill = (typeof prefills)[number];

export const planFieldsSchema = z.strictObject({
  name: text(120),
  note: text(5000),
  position: z.number(),
  /** Whether suggested values come from the latest workout or from the plan. */
  prefill: z.enum(prefills),
  deletedAt: instant.nullable(),
});

export type PlanFields = z.infer<typeof planFieldsSchema>;

export const planExerciseFieldsSchema = z.strictObject({
  planId: z.uuid(),
  exerciseId: z.uuid(),
  position: z.number(),
  setCount: z.number().int().min(1).max(20),
  target: text(120),
  note: text(5000),
  supersetId: z.uuid().nullable(),
  /** Planned values of each set. */
  weight: setFieldsSchema.shape.weight,
  reps: setFieldsSchema.shape.reps,
  duration: setFieldsSchema.shape.duration,
  distance: setFieldsSchema.shape.distance,
  kcal: setFieldsSchema.shape.kcal,
  deletedAt: instant.nullable(),
});

export type PlanExerciseFields = z.infer<typeof planExerciseFieldsSchema>;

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
