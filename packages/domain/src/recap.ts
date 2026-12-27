import { longestWeekStreak } from './periods.ts';
import { exerciseResults, isBetter, type Measure } from './records.ts';
import { shares, sumTotals, type PerformedWorkout, type Totals } from './statistics.ts';

/** The recap is shown from 12 December to 1 January, both included, by the local date. */
export function recapYear(today: Date): number | null {
  const [month, day] = [today.getMonth(), today.getDate()];
  if (month === 11 && day >= 12) return today.getFullYear();
  return month === 0 && day === 1 ? today.getFullYear() - 1 : null;
}

export interface Improvement {
  exerciseId: string;
  /** Estimated 1RM in grams. */
  from: number;
  to: number;
  percent: number;
}

export interface Recap {
  year: number;
  totals: Totals;
  /** Sets per day for each month, starting with January and the 1st. */
  days: number[][];
  favourite: { exerciseId: string; workouts: number; sets: number } | null;
  improvement: Improvement | null;
  /** How often a workout beat everything before it in an exercise. */
  records: number;
  /** Weeks in a row with a workout. */
  streak: number;
}

/** Null if the year has no workouts. Earlier years are needed to recognise records. */
export function recapOf(workouts: PerformedWorkout[], year: number): Recap | null {
  const inYear = workouts.filter(({ startedAt }) => new Date(startedAt).getFullYear() === year);
  if (inYear.length === 0) return null;

  const days = Array.from({ length: 12 }, (_, month) =>
    Array.from({ length: new Date(year, month + 1, 0).getDate() }, () => 0),
  );
  for (const { startedAt, exercises } of inYear) {
    const date = new Date(startedAt);
    const month = days[date.getMonth()];
    const sets = exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
    // A workout without sets still was a day of training.
    if (month) month[date.getDate() - 1] = (month[date.getDate() - 1] ?? 0) + Math.max(sets, 1);
  }

  const byExercise = shares(inYear, 'exerciseId');
  const [favourite] = byExercise.toSorted((a, b) => b.workouts - a.workouts || b.sets - a.sets);
  let records = 0;
  let improvement: Improvement | null = null;
  for (const { id } of byExercise) {
    if (id === null) continue;
    const progress = progressOf(workouts, id, year);
    records += progress.records;
    if ((progress.improvement?.percent ?? 0) > (improvement?.percent ?? 0)) {
      improvement = progress.improvement;
    }
  }
  return {
    year,
    totals: sumTotals(inYear),
    days,
    favourite: favourite?.id
      ? { exerciseId: favourite.id, workouts: favourite.workouts, sets: favourite.sets }
      : null,
    improvement,
    records,
    streak: longestWeekStreak(inYear.map(({ startedAt }) => new Date(startedAt))),
  };
}

const COMPARED: Measure[] = ['oneRepMax', 'distance', 'duration', 'reps'];

function progressOf(workouts: PerformedWorkout[], exerciseId: string, year: number) {
  const results = exerciseResults(workouts, exerciseId);
  const measure = COMPARED.find((name) => results.some(({ values }) => name in values));
  let best: number | undefined;
  let records = 0;
  const inYear: number[] = [];
  for (const { values, startedAt } of results) {
    const value = measure && values[measure];
    if (!measure || value === undefined) continue;
    const current = new Date(startedAt).getFullYear() === year;
    if (current) inYear.push(value);
    const beaten = best !== undefined && isBetter(measure, value, best);
    if (beaten && current) records += 1;
    if (best === undefined || beaten) best = value;
  }
  const [from] = inYear;
  const to = Math.max(...inYear);
  // Two workouts are too few to speak of progress.
  const improvement =
    measure === 'oneRepMax' && from && inYear.length >= 3 && to > from
      ? { exerciseId, from, to, percent: Math.round((to / from - 1) * 100) }
      : null;
  return { records, improvement };
}
