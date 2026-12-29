import type {
  CategoryFields,
  ExerciseFields,
  SetFields,
  WorkoutExerciseFields,
  WorkoutFields,
} from '@fit-track/contracts';
import { byPosition } from './position.ts';
import type { PerformedSet, PerformedWorkout } from './statistics.ts';

export interface Row<Fields> {
  id: string;
  fields: Fields;
}

export interface TrainingRows {
  workouts: Row<WorkoutFields>[];
  workoutExercises: Row<WorkoutExerciseFields>[];
  sets: Row<SetFields>[];
  exercises: Row<ExerciseFields>[];
  categories: Row<CategoryFields>[];
}

export interface TrainingHistory {
  /** Finished workouts, oldest first. */
  workouts: PerformedWorkout[];
  /** Also deleted ones, because workouts keep them. */
  exercises: Map<string, ExerciseFields>;
  categories: Map<string, CategoryFields>;
}

/** Everything that counts in statistics: confirmed sets of finished workouts. */
export function buildHistory(rows: TrainingRows): TrainingHistory {
  const exercises = new Map(rows.exercises.map(({ id, fields }) => [id, fields]));
  const categories = new Map(
    rows.categories.flatMap(({ id, fields }) =>
      fields.deletedAt === null ? [[id, fields] as const] : [],
    ),
  );
  const sets = Map.groupBy(
    rows.sets.filter(({ fields }) => fields.deletedAt === null && fields.completedAt !== null),
    ({ fields }) => fields.workoutExerciseId,
  );
  const entries = Map.groupBy(
    rows.workoutExercises.filter(({ fields }) => fields.deletedAt === null),
    ({ fields }) => fields.workoutId,
  );
  const ordered = rows.workouts.toSorted((a, b) =>
    a.fields.startedAt.localeCompare(b.fields.startedAt),
  );
  const workouts = ordered.flatMap(({ id, fields }): PerformedWorkout[] => {
    const { startedAt, endedAt, deletedAt, bodyWeight } = fields;
    if (deletedAt !== null || endedAt === null) return [];
    const performed = (entries.get(id) ?? []).toSorted(byPosition).flatMap((entry) => {
      const done = sets.get(entry.id);
      const exercise = exercises.get(entry.fields.exerciseId);
      if (!done || !exercise) return [];
      const { categoryId, loadMode } = exercise;
      return [
        {
          exerciseId: entry.fields.exerciseId,
          categoryId: categoryId && categories.has(categoryId) ? categoryId : null,
          loadMode,
          target: entry.fields.target ?? null,
          sets: done.toSorted(byPosition).map((set): PerformedSet => set.fields),
        },
      ];
    });
    return [{ id, startedAt, endedAt, bodyWeight: bodyWeight ?? null, exercises: performed }];
  });
  return { workouts, exercises, categories };
}
