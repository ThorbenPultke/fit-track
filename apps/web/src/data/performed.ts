import type { ExerciseFields } from '@fit-track/contracts';
import { byPosition, type PerformedSet, type PerformedWorkout } from '@fit-track/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import type { LocalStore } from './local-store.ts';

export interface TrainingHistory {
  /** Finished workouts, oldest first. */
  workouts: PerformedWorkout[];
  /** Also deleted ones, because workouts keep them. */
  exercises: Map<string, ExerciseFields>;
  categories: Map<string, string>;
}

/** Everything that counts in statistics: confirmed sets of finished workouts. */
export async function loadHistory({ db }: LocalStore): Promise<TrainingHistory> {
  const [workoutRows, entryRows, setRows, exerciseRows, categoryRows] = await Promise.all([
    db.workouts.orderBy('fields.startedAt').toArray(),
    db.workoutExercises.toArray(),
    db.sets.toArray(),
    db.exercises.toArray(),
    db.categories.toArray(),
  ]);
  const exercises = new Map(exerciseRows.map(({ id, fields }) => [id, fields]));
  const categories = new Map(
    categoryRows.flatMap(({ id, fields }) =>
      fields.deletedAt === null ? [[id, fields.name] as const] : [],
    ),
  );
  const sets = Map.groupBy(
    setRows.filter(({ fields }) => fields.deletedAt === null && fields.completedAt !== null),
    ({ fields }) => fields.workoutExerciseId,
  );
  const entries = Map.groupBy(
    entryRows.filter(({ fields }) => fields.deletedAt === null),
    ({ fields }) => fields.workoutId,
  );
  const workouts = workoutRows.flatMap(({ id, fields }): PerformedWorkout[] => {
    const { startedAt, endedAt, deletedAt, bodyWeight } = fields;
    if (deletedAt !== null || endedAt === null) return [];
    const performed = (entries.get(id) ?? []).sort(byPosition).flatMap((entry) => {
      const done = sets.get(entry.id);
      const exercise = exercises.get(entry.fields.exerciseId);
      if (!done || !exercise) return [];
      const { categoryId, loadMode } = exercise;
      return [
        {
          exerciseId: entry.fields.exerciseId,
          categoryId: categoryId && categories.has(categoryId) ? categoryId : null,
          loadMode,
          sets: done.sort(byPosition).map((set): PerformedSet => set.fields),
        },
      ];
    });
    return [{ id, startedAt, endedAt, bodyWeight: bodyWeight ?? null, exercises: performed }];
  });
  return { workouts, exercises, categories };
}

/** Shown at once when changing between pages, until the fresh result is there. */
const latest = new WeakMap<LocalStore, TrainingHistory>();

export function useHistory(store: LocalStore): TrainingHistory | undefined {
  return useLiveQuery(
    async () => {
      const history = await loadHistory(store);
      latest.set(store, history);
      return history;
    },
    [store],
    latest.get(store),
  );
}
