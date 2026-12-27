import type { ExerciseFields, SetFields } from '@fit-track/contracts';

type LoadSet = Pick<SetFields, 'weight' | 'reps' | 'kind' | 'completedAt'>;

/** The weight moved in one repetition, in grams. Null if the body weight is needed but unknown. */
export function setLoad(
  weight: number | null,
  loadMode: ExerciseFields['loadMode'],
  bodyWeight: number | null,
): number | null {
  if (loadMode === 'external') return weight;
  if (bodyWeight === null) return null;
  if (loadMode === 'bodyweight') return bodyWeight;
  const extra = weight ?? 0;
  return loadMode === 'bodyweight_plus' ? bodyWeight + extra : Math.max(0, bodyWeight - extra);
}

/** Moved load in grams. Only completed working and drop sets with repetitions count. */
export function setVolume(
  set: LoadSet,
  loadMode: ExerciseFields['loadMode'],
  bodyWeight: number | null,
): number {
  if (set.completedAt === null || set.kind === 'warmup' || !set.reps) return 0;
  // Without a body weight at least the extra weight counts.
  const fallback = loadMode === 'bodyweight_plus' ? set.weight : null;
  return (setLoad(set.weight, loadMode, bodyWeight) ?? fallback ?? 0) * set.reps;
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
