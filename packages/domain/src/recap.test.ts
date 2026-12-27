import { expect, it } from 'vitest';
import { recapOf, recapYear } from './recap.ts';
import type { PerformedWorkout } from './statistics.ts';

it.each([
  [new Date(2026, 11, 11, 23, 59, 59), null],
  [new Date(2026, 11, 12, 0, 0, 0), 2026],
  [new Date(2026, 11, 31, 23, 59, 59), 2026],
  [new Date(2027, 0, 1, 23, 59, 59), 2026],
  [new Date(2027, 0, 2, 0, 0, 0), null],
  [new Date(2026, 6, 1), null],
])('at %s shows the recap of %s', (today, year) => {
  expect(recapYear(today)).toBe(year);
});

function workout(start: Date, sets: Record<string, [number, number][]>): PerformedWorkout {
  return {
    id: start.toISOString(),
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + 3_600_000).toISOString(),
    bodyWeight: null,
    exercises: Object.entries(sets).map(([exerciseId, values]) => ({
      exerciseId,
      categoryId: null,
      loadMode: 'external',
      sets: values.map(([weight, reps]) => ({
        kind: 'working',
        weight: weight * 1000,
        reps,
        duration: null,
        distance: null,
        kcal: null,
        completedAt: start.toISOString(),
      })),
    })),
  };
}

it('sums up the year and compares it with the years before', () => {
  const recap = recapOf(
    [
      workout(new Date(2025, 11, 31, 23), { bench: [[100, 1]] }),
      // Not a record, because 100 kg were lifted the year before.
      workout(new Date(2026, 0, 1, 1), { bench: [[80, 1]], squat: [[100, 1]] }),
      workout(new Date(2026, 0, 8), { bench: [[90, 1]] }),
      // 26 % more than 80 kg, and the only record of this exercise.
      workout(new Date(2026, 0, 14), {
        bench: [
          [101, 1],
          [60, 5],
        ],
      }),
      // A record, but only two workouts, so not an improvement to show.
      workout(new Date(2026, 1, 28), { squat: [[200, 1]] }),
      workout(new Date(2027, 0, 1), { bench: [[150, 1]] }),
    ],
    2026,
  );
  expect(recap).toMatchObject({
    totals: { workouts: 4, duration: 4 * 3600, sets: 6 },
    favourite: { exerciseId: 'bench', workouts: 3, sets: 4 },
    improvement: { exerciseId: 'bench', from: 80_000, to: 101_000, percent: 26 },
    records: 2,
    streak: 3,
  });
  expect(recap?.totals.volume).toBe((80 + 100 + 90 + 101 + 300 + 200) * 1000);
  expect(recap?.days.map((month) => month.length)).toEqual([
    31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
  ]);
  expect(recap?.days[0]?.[0]).toBe(2);
  expect(recap?.days[1]?.[27]).toBe(1);
  expect(recapOf([], 2026)).toBeNull();
});
