import { describe, expect, it } from 'vitest';
import { longestWeekStreak, periodStart, periodsBetween } from './periods.ts';
import { bestResult, bestSet, exerciseResults, measuresOf, oneRepMax } from './records.ts';
import {
  onlyExercises,
  shares,
  sumTotals,
  totalsByPeriod,
  type PerformedExercise,
  type PerformedSet,
  type PerformedWorkout,
} from './statistics.ts';

const at = (month: number, day: number, hour = 18) => new Date(2026, month - 1, day, hour);

function set(values: Partial<PerformedSet>): PerformedSet {
  return {
    kind: 'working',
    weight: null,
    reps: null,
    duration: null,
    distance: null,
    kcal: null,
    completedAt: at(1, 1).toISOString(),
    ...values,
  };
}

const kg = (weight: number, reps: number, kind: PerformedSet['kind'] = 'working') =>
  set({ weight: weight * 1000, reps, kind });

function exercise(
  exerciseId: string,
  sets: PerformedSet[],
  loadMode: PerformedExercise['loadMode'] = 'external',
  categoryId = 'chest',
): PerformedExercise {
  return { exerciseId, categoryId, loadMode, sets };
}

function workout(
  start: Date,
  minutes: number,
  exercises: PerformedExercise[],
  bodyWeight: number | null = null,
): PerformedWorkout {
  return {
    id: start.toISOString(),
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
    bodyWeight,
    exercises,
  };
}

const workouts = [
  // Volume 80 × 8 + 80 × 6 = 1120 kg. The warm-up counts as a set but not as volume.
  workout(at(1, 5), 60, [exercise('bench', [kg(40, 10, 'warmup'), kg(80, 8), kg(80, 6)])]),
  // Volume 85 × 5 = 425 kg, and (70 + 10) × 5 = 400 kg.
  workout(
    at(1, 7),
    45,
    [exercise('bench', [kg(85, 5)]), exercise('pull-up', [kg(10, 5)], 'bodyweight_plus', 'back')],
    70_000,
  ),
  workout(at(1, 20), 30, [exercise('run', [set({ duration: 1800, distance: 5200 })])]),
];

describe('totals', () => {
  it('adds up workouts, time, volume and sets', () => {
    expect(sumTotals(workouts)).toEqual({
      workouts: 3,
      duration: 135 * 60,
      volume: 1_945_000,
      sets: 6,
    });
  });

  it('shows weeks without a workout as empty', () => {
    const weeks = totalsByPeriod(workouts, 'week', at(1, 1), at(1, 22));
    expect(weeks.map(({ start }) => start.getDate())).toEqual([29, 5, 12, 19]);
    expect(weeks.map((week) => week.workouts)).toEqual([0, 2, 0, 1]);
    expect(weeks[1]?.volume).toBe(1_945_000);
  });

  it('counts sets and workouts per category', () => {
    expect(shares(workouts, 'categoryId')).toEqual([
      { id: 'chest', sets: 5, workouts: 3 },
      { id: 'back', sets: 1, workouts: 1 },
    ]);
    const back = onlyExercises(workouts, ({ categoryId }) => categoryId === 'back');
    expect(sumTotals(back)).toMatchObject({ workouts: 1, volume: 400_000 });
  });
});

describe('periods', () => {
  it('starts weeks on Monday', () => {
    expect(periodStart(new Date(2026, 11, 27, 23), 'week')).toEqual(new Date(2026, 11, 21));
    expect(periodStart(new Date(2026, 11, 28), 'week')).toEqual(new Date(2026, 11, 28));
  });

  it('keeps every week of a year although clocks change', () => {
    const weeks = periodsBetween(at(1, 5), at(12, 31), 'week');
    expect(weeks).toHaveLength(52);
    expect(weeks.every((week) => week.getDay() === 1 && week.getHours() === 0)).toBe(true);
  });

  it('finds the longest streak of weeks', () => {
    expect(longestWeekStreak([])).toBe(0);
    // Around the end of March and the change to summer time, then a gap.
    const days = [at(3, 20), at(3, 24), at(3, 23), at(4, 5), at(4, 20)];
    expect(longestWeekStreak(days)).toBe(3);
  });
});

describe('records', () => {
  it('estimates the one-repetition maximum', () => {
    expect(oneRepMax(100_000, 1)).toBe(100_000);
    // 80 × (1 + 8 / 30) = 101.333
    expect(oneRepMax(80_000, 8)).toBe(101_333);
    expect(oneRepMax(20_000, 25)).toBeNull();
  });

  it('finds the best values and when they were reached', () => {
    const results = exerciseResults(workouts, 'bench');
    expect(results.map(({ values }) => values)).toEqual([
      { oneRepMax: 101_333, weight: 80_000, reps: 8, volume: 1_120_000 },
      { oneRepMax: 99_167, weight: 85_000, reps: 5, volume: 425_000 },
    ]);
    expect(bestResult(results, 'oneRepMax')?.startedAt).toBe(workouts[0]?.startedAt);
    expect(bestResult(results, 'weight')?.startedAt).toBe(workouts[1]?.startedAt);
    expect(bestSet(workouts, 'bench')?.set).toMatchObject({ weight: 85_000, reps: 5 });
  });

  it('adds the body weight, and leaves the estimate out without one', () => {
    // 80 × (1 + 5 / 30) = 93.333
    expect(exerciseResults(workouts, 'pull-up')[0]?.values.oneRepMax).toBe(93_333);
    const unknown = [workout(at(1, 1), 1, [exercise('pull-up', [kg(10, 5)], 'bodyweight_plus')])];
    expect(exerciseResults(unknown, 'pull-up')[0]?.values).toEqual({
      weight: 10_000,
      reps: 5,
      volume: 50_000,
    });
  });

  it('prefers less support', () => {
    const assisted = [30, 20, 25].map((support, index) =>
      workout(at(1, index + 1), 10, [exercise('dip', [kg(support, 8)], 'assisted')]),
    );
    expect(bestResult(exerciseResults(assisted, 'dip'), 'assistance')?.value).toBe(20_000);
    expect(bestSet(assisted, 'dip')?.set.weight).toBe(20_000);
  });

  it('shows time and distance for exercises without weight', () => {
    expect(measuresOf({ metrics: ['duration', 'distance', 'kcal'], loadMode: 'external' })).toEqual(
      ['distance', 'duration', 'kcal'],
    );
    expect(exerciseResults(workouts, 'run')[0]?.values).toEqual({
      duration: 1800,
      distance: 5200,
    });
  });
});
