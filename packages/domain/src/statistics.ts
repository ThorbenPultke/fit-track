import type { ExerciseFields, SetFields } from '@fit-track/contracts';
import { periodStart, periodsBetween, type PeriodUnit } from './periods.ts';
import { setVolume } from './volume.ts';

export type PerformedSet = Pick<
  SetFields,
  'kind' | 'weight' | 'reps' | 'duration' | 'distance' | 'kcal' | 'completedAt'
>;

export interface PerformedExercise {
  exerciseId: string;
  categoryId: string | null;
  loadMode: ExerciseFields['loadMode'];
  /** For example "8–12 reps", as it was in the workout. */
  target?: string | null;
  /** Completed sets only. */
  sets: PerformedSet[];
}

/** A finished workout, reduced to what counts. */
export interface PerformedWorkout {
  id: string;
  startedAt: string;
  endedAt: string;
  bodyWeight: number | null;
  exercises: PerformedExercise[];
}

export const totalNames = ['workouts', 'duration', 'volume', 'sets'] as const;

/** Duration in seconds, volume in grams. */
export type Totals = Record<(typeof totalNames)[number], number>;

export function workoutTotals(workout: PerformedWorkout): Totals {
  const seconds = (Date.parse(workout.endedAt) - Date.parse(workout.startedAt)) / 1000;
  const totals = { workouts: 1, duration: Math.max(0, seconds), volume: 0, sets: 0 };
  for (const { sets, loadMode } of workout.exercises) {
    totals.sets += sets.length;
    for (const set of sets) totals.volume += setVolume(set, loadMode, workout.bodyWeight);
  }
  return totals;
}

export function sumTotals(workouts: PerformedWorkout[]): Totals {
  const sum: Totals = { workouts: 0, duration: 0, volume: 0, sets: 0 };
  for (const workout of workouts) {
    const totals = workoutTotals(workout);
    for (const name of totalNames) sum[name] += totals[name];
  }
  return sum;
}

export interface PeriodTotals extends Totals {
  start: Date;
}

export function totalsByPeriod(
  workouts: PerformedWorkout[],
  unit: PeriodUnit,
  from: Date,
  to: Date,
): PeriodTotals[] {
  const groups = Map.groupBy(workouts, ({ startedAt }) =>
    periodStart(new Date(startedAt), unit).getTime(),
  );
  return periodsBetween(from, to, unit).map((start) => ({
    start,
    ...sumTotals(groups.get(start.getTime()) ?? []),
  }));
}

/** Keeps only matching exercises, and only workouts that contain one. */
export function onlyExercises(
  workouts: PerformedWorkout[],
  matches: (exercise: PerformedExercise) => boolean,
): PerformedWorkout[] {
  return workouts.flatMap((workout) => {
    const exercises = workout.exercises.filter(matches);
    return exercises.length > 0 ? [{ ...workout, exercises }] : [];
  });
}

export interface Share {
  id: string | null;
  sets: number;
  workouts: number;
}

/** Sets and workouts per category or exercise, most sets first. */
export function shares(workouts: PerformedWorkout[], by: 'categoryId' | 'exerciseId'): Share[] {
  const found = new Map<string | null, Share>();
  for (const { exercises } of workouts) {
    const counted = new Set<string | null>();
    for (const exercise of exercises) {
      const id = exercise[by];
      const share = found.get(id) ?? { id, sets: 0, workouts: 0 };
      share.sets += exercise.sets.length;
      if (!counted.has(id)) share.workouts += 1;
      counted.add(id);
      found.set(id, share);
    }
  }
  return [...found.values()].sort((a, b) => b.sets - a.sets);
}
