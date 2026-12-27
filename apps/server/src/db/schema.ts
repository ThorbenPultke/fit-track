import type { LoadMode, Metric, Prefill, SetKind } from '@fit-track/contracts';
import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  customType,
  doublePrecision,
  index,
  integer,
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

/**
 * Columns that every synced table needs. References between synced rows are deliberately not
 * foreign keys: a restored server may receive a child before its parent.
 */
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
    bodyWeight: integer('body_weight'),
    planId: uuid('plan_id'),
  },
  (table) => [index('workouts_profile_rev').on(table.profileId, table.rev)],
);

export const categories = pgTable(
  'categories',
  { ...syncColumns(), name: text().notNull() },
  (table) => [index('categories_profile_rev').on(table.profileId, table.rev)],
);

export const exercises = pgTable(
  'exercises',
  {
    ...syncColumns(),
    name: text().notNull(),
    categoryId: uuid('category_id'),
    metrics: text().array().$type<Metric[]>().notNull(),
    loadMode: text('load_mode').$type<LoadMode>().notNull(),
    note: text().notNull(),
    restSeconds: integer('rest_seconds'),
  },
  (table) => [index('exercises_profile_rev').on(table.profileId, table.rev)],
);

export const workoutExercises = pgTable(
  'workout_exercises',
  {
    ...syncColumns(),
    workoutId: uuid('workout_id').notNull(),
    exerciseId: uuid('exercise_id').notNull(),
    position: doublePrecision().notNull(),
    note: text().notNull(),
    target: text(),
    supersetId: uuid('superset_id'),
  },
  (table) => [index('workout_exercises_profile_rev').on(table.profileId, table.rev)],
);

/** Values of a performed or planned set, in grams, seconds and metres. */
const valueColumns = () => ({
  weight: integer(),
  reps: integer(),
  duration: integer(),
  distance: integer(),
  kcal: integer(),
});

export const sets = pgTable(
  'sets',
  {
    ...syncColumns(),
    workoutExerciseId: uuid('workout_exercise_id').notNull(),
    position: doublePrecision().notNull(),
    kind: text().$type<SetKind>().notNull(),
    ...valueColumns(),
    note: text().notNull(),
    completedAt: instant('completed_at'),
  },
  (table) => [index('sets_profile_rev').on(table.profileId, table.rev)],
);

export const plans = pgTable(
  'plans',
  {
    ...syncColumns(),
    name: text().notNull(),
    note: text().notNull(),
    position: doublePrecision().notNull(),
    prefill: text().$type<Prefill>().notNull(),
  },
  (table) => [index('plans_profile_rev').on(table.profileId, table.rev)],
);

export const planExercises = pgTable(
  'plan_exercises',
  {
    ...syncColumns(),
    planId: uuid('plan_id').notNull(),
    exerciseId: uuid('exercise_id').notNull(),
    position: doublePrecision().notNull(),
    setCount: integer('set_count').notNull(),
    target: text().notNull(),
    note: text().notNull(),
    supersetId: uuid('superset_id'),
    ...valueColumns(),
  },
  (table) => [index('plan_exercises_profile_rev').on(table.profileId, table.rev)],
);
