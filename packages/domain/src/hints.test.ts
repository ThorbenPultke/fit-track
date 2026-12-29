import type { CategoryFields, ExerciseFields } from '@fit-track/contracts';
import { describe, expect, it } from 'vitest';
import { findInsights, parseRepTarget, type Hint } from './hints.ts';
import type { PerformedExercise, PerformedWorkout } from './statistics.ts';

const now = new Date('2026-12-01T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

type Sets = [weight: number | null, reps: number, kind?: 'warmup' | 'drop'][];

function done(exerciseId: string, sets: Sets, extra: Partial<PerformedExercise> = {}) {
  return {
    exerciseId,
    categoryId: 'chest',
    loadMode: 'external' as const,
    sets: sets.map(([weight, reps, kind]) => ({
      kind: kind ?? ('working' as const),
      weight: weight === null ? null : weight * 1000,
      reps,
      duration: null,
      distance: null,
      kcal: null,
      completedAt: daysAgo(0),
    })),
    ...extra,
  };
}

function workout(days: number, exercises: PerformedExercise[], bodyWeight: number | null = null) {
  const time = daysAgo(days);
  return { id: time, startedAt: time, endedAt: time, bodyWeight, exercises };
}

const fields = (extra: Partial<ExerciseFields> = {}): ExerciseFields => ({
  name: 'Bench press',
  categoryId: 'chest',
  metrics: ['weight', 'reps'],
  loadMode: 'external',
  note: '',
  restSeconds: null,
  deletedAt: null,
  ...extra,
});

function insights(
  workouts: PerformedWorkout[],
  exercises: Record<string, ExerciseFields> = { bench: fields() },
  categories: Record<string, CategoryFields> = { chest: { name: 'Chest', deletedAt: null } },
) {
  return findInsights(
    {
      workouts: workouts.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt)),
      exercises: new Map(Object.entries(exercises)),
      categories: new Map(Object.entries(categories)),
    },
    now,
  );
}

/** One bench session per week, the last one 2 days ago. */
const weekly = (sessions: Sets[], extra: Partial<PerformedExercise> = {}) =>
  sessions.map((sets, index) =>
    workout(2 + 7 * (sessions.length - 1 - index), [done('bench', sets, extra)]),
  );
const hintsFor = (sessions: Sets[], extra?: Partial<PerformedExercise>): Hint[] =>
  insights(weekly(sessions, extra)).hints;

describe('progress', () => {
  it('suggests one more repetition after three sessions at the usual number', () => {
    const same: Sets = [
      [60, 8],
      [60, 8],
    ];
    expect(hintsFor([same, same, same, same])).toEqual([
      { kind: 'reps', exerciseId: 'bench', weight: 60_000, reps: 8, nextReps: 9 },
    ]);
  });

  it('suggests the smallest step used so far after two sessions at the upper end', () => {
    const target = { target: '8–10 reps' };
    expect(
      hintsFor(
        [
          [[55, 10]],
          [[57.5, 10]],
          [[60, 10]],
          [
            [60, 11],
            [60, 10],
          ],
        ],
        target,
      ),
    ).toEqual([
      { kind: 'weight', exerciseId: 'bench', weight: 60_000, reps: 10, nextWeight: 62_500 },
    ]);
  });

  it('counts the weakest of the top sets and ignores lighter sets and warm-ups', () => {
    const target = { target: '8-10' };
    const session: Sets = [
      [60, 3, 'warmup'],
      [50, 5],
      [60, 10],
      [60, 7],
    ];
    expect(hintsFor([session, session, session, session], target)).toEqual([]);
  });

  it('asks for more repetitions first when the step is large', () => {
    const target = { target: '8-10' };
    const ten: Sets = [[10, 10]];
    const twelve: Sets = [[10, 12]];
    expect(hintsFor([[[8, 10]], ten, ten, ten], target)).toMatchObject([
      { kind: 'reps', nextReps: 11 },
    ]);
    expect(hintsFor([[[8, 10]], ten, twelve, twelve], target)).toMatchObject([
      { kind: 'weight', nextWeight: 12_000 },
    ]);
  });

  it('takes away support in assisted exercises', () => {
    const list = weekly([[[30, 10]], [[25, 10]], [[20, 10]], [[20, 10]]], {
      loadMode: 'assisted',
      target: '8-10',
    }).map((entry) => ({ ...entry, bodyWeight: 80_000 }));
    expect(insights(list, { bench: fields({ loadMode: 'assisted' }) }).hints).toMatchObject([
      { kind: 'weight', weight: 20_000, nextWeight: 15_000 },
    ]);
  });

  it('counts repetitions without a weight', () => {
    const push: Sets = [[null, 12]];
    const list = weekly([push, push, push, push], { loadMode: 'bodyweight' });
    const exercises = { bench: fields({ metrics: ['reps'], loadMode: 'bodyweight' }) };
    expect(insights(list, exercises).hints).toMatchObject([
      { kind: 'reps', weight: null, nextReps: 13 },
    ]);
  });

  it('stays quiet with little data, old, hidden or deleted exercises', () => {
    const same: Sets = [[60, 8]];
    expect(hintsFor([same, same, same])).toEqual([]);
    const list = weekly([same, same, same, same]);
    expect(insights(list, { bench: fields({ hintsOff: true }) }).hints).toEqual([]);
    expect(insights(list, { bench: fields({ deletedAt: daysAgo(1) }) }).hints).toEqual([]);
    const old = list.map((entry, index) => workout(60 + 7 * index, entry.exercises));
    expect(
      insights([...old, workout(50, []), workout(35, []), workout(18, []), workout(1, [])]).hints,
    ).toEqual([]);
  });
});

describe('plateau', () => {
  /** Every 3.5 days for 18 weeks. */
  const steady = (recent: (index: number) => Sets, every = 3.5) => {
    const list: PerformedWorkout[] = [];
    for (let days = 1, index = 0; days < 126; days += every, index++) {
      list.push(workout(days, [done('bench', days <= 42 ? recent(index) : [[80, 6]])]));
    }
    return insights(list).hints;
  };

  it('appears when progress was tried without a better estimate', () => {
    const varied = (index: number): Sets => (index % 2 ? [[80, 5]] : [[77.5, 5]]);
    expect(steady(varied)).toMatchObject([{ kind: 'plateau', advice: 'more_sets' }]);
    expect(steady(varied, 7)).toMatchObject([{ kind: 'plateau', advice: 'second_day' }]);
  });

  it('does not appear when nothing was tried or a set was better', () => {
    expect(steady(() => [[75, 5]]).filter(({ kind }) => kind === 'plateau')).toEqual([]);
    expect(
      steady((index) => (index === 3 ? [[85, 6]] : [[80, 5]])).filter(
        ({ kind }) => kind === 'plateau',
      ),
    ).toEqual([]);
  });
});

describe('fatigue and breaks', () => {
  const names = ['a', 'b', 'c', 'd'];
  const exercises = Object.fromEntries(names.map((name) => [name, fields({ name })]));
  const training = (weaker: string[], skip: (days: number) => boolean = () => false) =>
    [2, 5, 9, 16, 23, 30, 37, 44, 51, 58, 65]
      .filter((days) => !skip(days))
      .map((days) =>
        workout(
          days,
          names.map((name) => done(name, [[days < 7 && weaker.includes(name) ? 70 : 80, 6]])),
        ),
      );

  it('needs three exercises and half of the current ones', () => {
    expect(insights(training(['a', 'b', 'c']), exercises).hints).toEqual([
      { kind: 'fatigue', exerciseIds: ['a', 'b', 'c'] },
    ]);
    expect(
      insights(training(['a', 'b']), exercises).hints.some(({ kind }) => kind === 'fatigue'),
    ).toBe(false);
  });

  it('does not mistake a careful start after a break for fatigue', () => {
    const after = training(['a', 'b', 'c'], (days) => days > 5 && days < 30);
    expect(insights(after, exercises).hints.some(({ kind }) => kind === 'fatigue')).toBe(false);
  });

  it.each([
    [20, undefined],
    [21, 10],
    [55, 10],
    [56, 20],
  ])('suggests a lighter start after a break of %i days', (days, percent) => {
    const [hint] = insights([workout(days, [done('bench', [[60, 8]])])]).hints;
    expect(hint).toEqual(percent && { kind: 'break', days, percent });
  });
});

describe('record', () => {
  it('appears only when the last session was below the best', () => {
    // 100 × 5 is an estimate of 116.7 kg, 100 × 6 is 120 kg.
    const best: Sets = [[102.5, 5]];
    expect(hintsFor([[[95, 5]], best, [[95, 5]], [[100, 5]]])).toEqual([
      { kind: 'record', exerciseId: 'bench', weight: 100_000, reps: 6, best: 119_583 },
    ]);
    expect(hintsFor([[[95, 5]], [[97.5, 5]], [[95, 5]], best])).toEqual([]);
  });
});

describe('sets per week', () => {
  const chest = (count: number): Sets => Array.from({ length: count }, () => [60, 8]);

  it('averages four weeks without warm-ups', () => {
    const list = [
      workout(1, [done('bench', [[20, 10, 'warmup'], ...chest(10)])]),
      workout(8, [done('bench', chest(10))]),
      workout(29, [done('bench', chest(10))]),
    ];
    expect(insights(list).weeklySets).toEqual([
      { categoryId: 'chest', setsPerWeek: 5, daysPerWeek: 0.5 },
    ]);
  });

  it('points out only categories in focus', () => {
    const list = [workout(1, [done('bench', chest(10))])];
    const legs = { name: 'Legs', deletedAt: null, focus: true };
    expect(insights(list, { bench: fields() }, { legs }).hints).toEqual([
      { kind: 'focus', categoryId: 'legs', setsPerWeek: 0 },
    ]);
    expect(insights(list).hints).toEqual([]);
  });
});

it.each([
  ['8–12', 8, 12],
  ['3 x 8-10 reps', 8, 10],
  ['8 bis 10 Wdh.', 8, 10],
  ['10 reps', 10, 12],
  ['3x5', 5, 7],
  ['6-8 @ RPE 8', 6, 8],
])('reads the target %s', (target, low, high) => {
  expect(parseRepTarget(target)).toEqual({ low, high });
});

it.each([
  '',
  '60 s',
  '30-45 s',
  '30–45 min',
  '3-4 sets',
  '70-80 %',
  '80 kg',
  'AMRAP',
  '12-8',
  '2-3 km',
])('does not take %j for repetitions', (target) => expect(parseRepTarget(target)).toBeNull());
