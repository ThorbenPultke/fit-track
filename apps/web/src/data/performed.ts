import { buildHistory, type TrainingHistory } from '@fit-track/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import type { LocalStore } from './local-store.ts';

export type { TrainingHistory };

export async function loadHistory({ db }: LocalStore): Promise<TrainingHistory> {
  const [workouts, workoutExercises, sets, exercises, categories] = await Promise.all([
    db.workouts.toArray(),
    db.workoutExercises.toArray(),
    db.sets.toArray(),
    db.exercises.toArray(),
    db.categories.toArray(),
  ]);
  return buildHistory({ workouts, workoutExercises, sets, exercises, categories });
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
