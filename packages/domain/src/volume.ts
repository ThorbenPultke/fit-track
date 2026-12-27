import type { ExerciseFields, SetFields } from '@fit-track/contracts';

type LoadSet = Pick<SetFields, 'weight' | 'reps' | 'kind' | 'completedAt'>;

/** Moved load in grams. Only completed working and drop sets with repetitions count. */
export function setVolume(
  set: LoadSet,
  loadMode: ExerciseFields['loadMode'],
  bodyWeight: number | null,
): number {
  if (set.completedAt === null || set.kind === 'warmup' || !set.reps) return 0;
  const weight = set.weight ?? 0;
  if (loadMode === 'external') return weight * set.reps;
  if (loadMode === 'bodyweight') return (bodyWeight ?? 0) * set.reps;
  if (loadMode === 'bodyweight_plus') return ((bodyWeight ?? 0) + weight) * set.reps;
  return bodyWeight === null ? 0 : Math.max(0, bodyWeight - weight) * set.reps;
}

export interface WorkoutSummary {
  exercises: number;
  /** Completed sets. */
  sets: number;
  /** Suggested sets that nobody confirmed. */
  open: number;
  /** Grams. */
  volume: number;
}

export function summarize(
  exercises: { loadMode: ExerciseFields['loadMode']; sets: LoadSet[] }[],
  bodyWeight: number | null,
): WorkoutSummary {
  const summary = { exercises: 0, sets: 0, open: 0, volume: 0 };
  for (const { loadMode, sets } of exercises) {
    const done = sets.filter((set) => set.completedAt !== null).length;
    if (done > 0) summary.exercises += 1;
    summary.sets += done;
    summary.open += sets.length - done;
    for (const set of sets) summary.volume += setVolume(set, loadMode, bodyWeight);
  }
  return summary;
}
