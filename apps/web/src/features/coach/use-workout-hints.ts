import {
  findInsights,
  type ExerciseHint,
  type GeneralHint,
  type TrainingHistory,
} from '@fit-track/domain';
import { useEffect, useState } from 'react';
import { loadHistory } from '../../data/performed.ts';
import { useSettings } from '../../data/settings.ts';
import { useSession } from '../../session.tsx';

export interface WorkoutHints {
  history: TrainingHistory;
  /** About the whole workout. */
  general: GeneralHint[];
  byExercise: Map<string, ExerciseHint>;
}

/**
 * Worked out once when a running workout is opened, because the running workout does not count
 * and reading the whole history after every set would be slow.
 */
export function useWorkoutHints(running: boolean): WorkoutHints | null {
  const { store } = useSession();
  const { showHints } = useSettings();
  const enabled = running && showHints;
  const [hints, setHints] = useState<WorkoutHints | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void loadHistory(store).then((history) => {
      if (!active) return;
      const general: GeneralHint[] = [];
      const byExercise = new Map<string, ExerciseHint>();
      for (const hint of findInsights(history, new Date()).hints) {
        if ('exerciseId' in hint) byExercise.set(hint.exerciseId, hint);
        else if (hint.kind !== 'focus') general.push(hint);
      }
      setHints({ history, general, byExercise });
    });
    return () => {
      active = false;
    };
  }, [store, enabled]);
  return enabled ? hints : null;
}
