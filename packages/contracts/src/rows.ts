import { z } from 'zod';
import { instantSchema, textSchema } from './values.ts';

const grams = z.number().int().min(0).max(1_000_000);

export const workoutFieldsSchema = z.strictObject({
  name: textSchema(120),
  note: textSchema(5000),
  startedAt: instantSchema,
  endedAt: instantSchema.nullable(),
  /** Grams. Added after the first release, so rows from older clients may lack it. */
  bodyWeight: grams.nullable().optional(),
  /** The plan it was started from. The workout is a copy, so later plan edits do not change it. */
  planId: z.uuid().nullable().optional(),
  deletedAt: instantSchema.nullable(),
});

export type WorkoutFields = z.infer<typeof workoutFieldsSchema>;

export const categoryFieldsSchema = z.strictObject({
  name: textSchema(60),
  /** Whether hints should watch the number of sets per week. */
  focus: z.boolean().nullable().optional(),
  deletedAt: instantSchema.nullable(),
});

export type CategoryFields = z.infer<typeof categoryFieldsSchema>;

export const metrics = ['weight', 'reps', 'duration', 'distance', 'kcal'] as const;
export type Metric = (typeof metrics)[number];

export const loadModes = ['external', 'bodyweight', 'bodyweight_plus', 'assisted'] as const;
export type LoadMode = (typeof loadModes)[number];

export const exerciseFieldsSchema = z.strictObject({
  name: textSchema(120),
  categoryId: z.uuid().nullable(),
  /** What a set of this exercise records. */
  metrics: z.array(z.enum(metrics)).min(1).max(metrics.length),
  /** How weight and body weight add up to the load. */
  loadMode: z.enum(loadModes),
  note: textSchema(5000),
  /** Null uses the default, 0 switches the rest timer off. */
  restSeconds: z.number().int().min(0).max(3600).nullable(),
  /** Whether hints about this exercise are switched off. */
  hintsOff: z.boolean().nullable().optional(),
  deletedAt: instantSchema.nullable(),
});

export type ExerciseFields = z.infer<typeof exerciseFieldsSchema>;

export const workoutExerciseFieldsSchema = z.strictObject({
  workoutId: z.uuid(),
  exerciseId: z.uuid(),
  position: z.number(),
  note: textSchema(5000),
  /** For example "8–10 reps", copied from the plan. */
  target: textSchema(120).optional().nullable(),
  /** Neighbouring exercises with the same id are done as a superset. */
  supersetId: z.uuid().nullable().optional(),
  deletedAt: instantSchema.nullable(),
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
  note: textSchema(1000),
  /** Null while the values are only a suggestion. Such sets never count. */
  completedAt: instantSchema.nullable(),
  deletedAt: instantSchema.nullable(),
});

export type SetFields = z.infer<typeof setFieldsSchema>;

export const prefills = ['latest', 'plan'] as const;
export type Prefill = (typeof prefills)[number];

export const planFieldsSchema = z.strictObject({
  name: textSchema(120),
  note: textSchema(5000),
  position: z.number(),
  /** Whether suggested values come from the latest workout or from the plan. */
  prefill: z.enum(prefills),
  deletedAt: instantSchema.nullable(),
});

export type PlanFields = z.infer<typeof planFieldsSchema>;

export const planExerciseFieldsSchema = z.strictObject({
  planId: z.uuid(),
  exerciseId: z.uuid(),
  position: z.number(),
  setCount: z.number().int().min(1).max(20),
  target: textSchema(120),
  note: textSchema(5000),
  supersetId: z.uuid().nullable(),
  /** Planned values of each set. */
  weight: setFieldsSchema.shape.weight,
  reps: setFieldsSchema.shape.reps,
  duration: setFieldsSchema.shape.duration,
  distance: setFieldsSchema.shape.distance,
  kcal: setFieldsSchema.shape.kcal,
  deletedAt: instantSchema.nullable(),
});

export type PlanExerciseFields = z.infer<typeof planExerciseFieldsSchema>;
