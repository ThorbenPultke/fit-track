import type { ExerciseFields } from '@fit-track/contracts';
import type { PerformedSet, PerformedWorkout } from './statistics.ts';
import { setLoad, setVolume } from './volume.ts';

/** With more repetitions the formula is no longer reliable. */
export const MAX_REPS_FOR_ONE_REP_MAX = 12;

/** Estimated weight for one repetition in grams, with the formula of Epley. */
export function oneRepMax(load: number, reps: number): number | null {
  if (load <= 0 || reps < 1 || reps > MAX_REPS_FOR_ONE_REP_MAX) return null;
  return reps === 1 ? load : Math.round(load * (1 + reps / 30));
}

export const measureNames = [
  'oneRepMax',
  'weight',
  'assistance',
  'reps',
  'volume',
  'duration',
  'distance',
  'kcal',
] as const;
export type Measure = (typeof measureNames)[number];

/** Less support is better, for everything else more is better. */
export const isBetter = (measure: Measure, value: number, than: number) =>
  measure === 'assistance' ? value < than : value > than;

/** What can be compared between workouts for this type of exercise, most telling first. */
export function measuresOf({
  metrics,
  loadMode,
}: Pick<ExerciseFields, 'metrics' | 'loadMode'>): Measure[] {
  const has = (metric: (typeof metrics)[number]) => metrics.includes(metric);
  const measures: Measure[] = [];
  if (has('weight') && has('reps')) measures.push('oneRepMax');
  if (has('weight')) measures.push(loadMode === 'assisted' ? 'assistance' : 'weight');
  if (has('reps')) measures.push('reps', 'volume');
  if (has('distance')) measures.push('distance');
  if (has('duration')) measures.push('duration');
  if (has('kcal')) measures.push('kcal');
  return measures;
}

export interface Result {
  workoutId: string;
  startedAt: string;
  values: Partial<Record<Measure, number>>;
}

/**
 * The best values of an exercise in each workout, oldest first. Volume is the sum of the workout.
 * Warm-up sets never count.
 */
export function exerciseResults(workouts: PerformedWorkout[], exerciseId: string): Result[] {
  const results = workouts.flatMap((workout): Result[] => {
    const values: Result['values'] = {};
    const offer = (measure: Measure, value: number | null) => {
      if (value === null || (value <= 0 && measure !== 'assistance')) return;
      const best = values[measure];
      if (best === undefined || isBetter(measure, value, best)) values[measure] = value;
    };
    let volume = 0;
    for (const exercise of workout.exercises) {
      if (exercise.exerciseId !== exerciseId) continue;
      const { loadMode } = exercise;
      for (const set of exercise.sets) {
        if (set.kind === 'warmup') continue;
        const load = setLoad(set.weight, loadMode, workout.bodyWeight);
        offer('oneRepMax', load === null ? null : oneRepMax(load, set.reps ?? 0));
        offer(loadMode === 'assisted' ? 'assistance' : 'weight', set.weight);
        offer('reps', set.reps);
        offer('duration', set.duration);
        offer('distance', set.distance);
        offer('kcal', set.kcal);
        volume += setVolume(set, loadMode, workout.bodyWeight);
      }
    }
    offer('volume', volume);
    const { id: workoutId, startedAt } = workout;
    return Object.keys(values).length > 0 ? [{ workoutId, startedAt, values }] : [];
  });
  return results.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

export interface BestValue {
  value: number;
  workoutId: string;
  startedAt: string;
}

/** The best value and when it was reached first. */
export function bestResult(results: Result[], measure: Measure): BestValue | null {
  let best: BestValue | null = null;
  for (const { values, workoutId, startedAt } of results) {
    const value = values[measure];
    if (value === undefined || (best && !isBetter(measure, value, best.value))) continue;
    best = { value, workoutId, startedAt };
  }
  return best;
}

/** The set with the highest load, then the most repetitions, time or distance. */
export function bestSet(
  workouts: PerformedWorkout[],
  exerciseId: string,
): { set: PerformedSet; workoutId: string; startedAt: string } | null {
  let best: { set: PerformedSet; workoutId: string; startedAt: string } | null = null;
  const ordered = workouts.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt));
  for (const { id: workoutId, startedAt, exercises } of ordered) {
    for (const exercise of exercises) {
      if (exercise.exerciseId !== exerciseId) continue;
      const sign = exercise.loadMode === 'assisted' ? -1 : 1;
      const rank = (set: PerformedSet) => [
        sign * (set.weight ?? 0),
        set.reps ?? 0,
        set.distance ?? 0,
        set.duration ?? 0,
      ];
      for (const set of exercise.sets) {
        if (set.kind === 'warmup') continue;
        if (!best || isHigher(rank(set), rank(best.set))) best = { set, workoutId, startedAt };
      }
    }
  }
  return best;
}

function isHigher(a: number[], b: number[]): boolean {
  const index = a.findIndex((value, at) => value !== b[at]);
  return index >= 0 && (a[index] ?? 0) > (b[index] ?? 0);
}
