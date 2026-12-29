import type { ExerciseFields, SetFields, SyncFields, SyncTableName } from '@fit-track/contracts';
import {
  buildHistory,
  byPosition,
  presetOf,
  summarize,
  type Row,
  type SetValues,
  type TrainingHistory,
} from '@fit-track/domain';
import { eq } from 'drizzle-orm';
import type { Database } from '../../db/database.ts';
import {
  categories,
  exercises,
  planExercises,
  plans,
  sets,
  suggestions,
  workoutExercises,
  workouts,
} from '../../db/schema.ts';

type Rows = { [T in SyncTableName]: Row<SyncFields<T>>[] };

/** The training of one profile. Everything a tool answers is worked out from this. */
export interface Training {
  rows: Rows;
  history: TrainingHistory;
}

const toRows = <T extends { id: string }>(found: T[]) =>
  found.map((row) => ({ id: row.id, fields: row }));

export async function loadTraining(db: Database, profileId: string): Promise<Training> {
  const [
    categoryRows,
    exerciseRows,
    workoutRows,
    entryRows,
    setRows,
    planRows,
    planExerciseRows,
    suggestionRows,
  ] = await Promise.all([
    db.select().from(categories).where(eq(categories.profileId, profileId)),
    db.select().from(exercises).where(eq(exercises.profileId, profileId)),
    db.select().from(workouts).where(eq(workouts.profileId, profileId)),
    db.select().from(workoutExercises).where(eq(workoutExercises.profileId, profileId)),
    db.select().from(sets).where(eq(sets.profileId, profileId)),
    db.select().from(plans).where(eq(plans.profileId, profileId)),
    db.select().from(planExercises).where(eq(planExercises.profileId, profileId)),
    db.select().from(suggestions).where(eq(suggestions.profileId, profileId)),
  ]);
  const rows: Rows = {
    categories: toRows(categoryRows),
    exercises: toRows(exerciseRows),
    workouts: toRows(workoutRows),
    workoutExercises: toRows(entryRows),
    sets: toRows(setRows),
    plans: toRows(planRows),
    planExercises: toRows(planExerciseRows),
    suggestions: toRows(suggestionRows),
  };
  return { rows, history: buildHistory(rows) };
}

export const isActive = ({ fields }: { fields: { deletedAt: string | null } }) =>
  fields.deletedAt === null;

export const round = (value: number, digits = 1) => Number(value.toFixed(digits));
export const kg = (grams: number) => round(grams / 1000, 2);

/** Only what was recorded, in the units people use. */
export function describeValues(values: SetValues) {
  const { weight, reps, duration, distance, kcal } = values;
  return {
    ...(weight !== null && { weightKg: kg(weight) }),
    ...(reps !== null && { reps }),
    ...(duration !== null && { durationSeconds: duration }),
    ...(distance !== null && { distanceKm: round(distance / 1000, 3) }),
    ...(kcal !== null && { kcal }),
  };
}

export const describeSet = (set: SetValues & Pick<SetFields, 'kind'> & { note?: string }) => ({
  ...describeValues(set),
  ...(set.kind !== 'working' && { kind: set.kind }),
  ...(set.note && { note: set.note }),
});

export const exerciseType = (exercise: Pick<ExerciseFields, 'metrics' | 'loadMode'>) =>
  presetOf(exercise) ?? 'custom';

export function categoryName({ history }: Training, categoryId: string | null): string | null {
  return (categoryId && history.categories.get(categoryId)?.name) || null;
}

/** The exercises of a workout with all confirmed sets, also while it is still running. */
export function entriesOf({ rows, history }: Training, workoutId: string) {
  return rows.workoutExercises
    .filter((entry) => isActive(entry) && entry.fields.workoutId === workoutId)
    .sort(byPosition)
    .map((entry) => ({
      entry: entry.fields,
      exercise: history.exercises.get(entry.fields.exerciseId),
      sets: rows.sets
        .filter((set) => isActive(set) && set.fields.workoutExerciseId === entry.id)
        .sort(byPosition)
        .map(({ fields }) => fields)
        .filter(({ completedAt }) => completedAt !== null),
    }));
}

export function totalsOf(entries: ReturnType<typeof entriesOf>, bodyWeight: number | null) {
  const { sets, volume } = summarize(
    entries.map((entry) => ({
      loadMode: entry.exercise?.loadMode ?? 'external',
      sets: entry.sets,
    })),
    bodyWeight,
  );
  return { sets, volumeKg: Math.round(volume / 1000) };
}
