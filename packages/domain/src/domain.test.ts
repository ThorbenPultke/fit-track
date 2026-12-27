import { expect, it } from 'vitest';
import {
  byPosition,
  formatClock,
  movedPosition,
  parseInput,
  presetNames,
  presetOf,
  setVolume,
  summarize,
  toInput,
  trackingOf,
} from './index.ts';

it('reads what people type', () => {
  expect(parseInput('weight', '82,5')).toBe(82_500);
  expect(parseInput('weight', '82.5')).toBe(82_500);
  expect(parseInput('weight', '20,')).toBe(20_000);
  expect(parseInput('weight', '1,2,3')).toBeUndefined();
  expect(parseInput('weight', '-5')).toBeUndefined();
  expect(parseInput('weight', '1001')).toBeUndefined();
  expect(parseInput('reps', '8')).toBe(8);
  expect(parseInput('reps', '8,5')).toBeUndefined();
  expect(parseInput('reps', ' ')).toBeNull();
  expect(parseInput('distance', '5,25')).toBe(5250);
  expect(parseInput('duration', '45')).toBe(45);
  expect(parseInput('duration', '130')).toBe(90);
  expect(parseInput('duration', '10000')).toBe(3600);
  expect(parseInput('duration', '1:30')).toBe(90);
  expect(parseInput('duration', '1:00:05')).toBe(3605);
  expect(parseInput('duration', 'abc')).toBeUndefined();
});

it('shows values so that they can be read back', () => {
  expect(toInput('weight', 82_500, 'de-DE')).toBe('82,5');
  expect(toInput('weight', 1_000_000, 'en-GB')).toBe('1000');
  expect(toInput('reps', null, 'de-DE')).toBe('');
  expect(formatClock(5)).toBe('0:05');
  for (const [metric, value] of [
    ['weight', 1_250],
    ['duration', 3700],
    ['distance', 10_020],
  ] as const)
    expect(parseInput(metric, toInput(metric, value, 'de-DE'))).toBe(value);
});

it('counts load by exercise type', () => {
  const set = { weight: 20_000, reps: 10, kind: 'working', completedAt: 'x' } as const;
  expect(setVolume(set, 'external', 80_000)).toBe(200_000);
  expect(setVolume(set, 'bodyweight', 80_000)).toBe(800_000);
  expect(setVolume(set, 'bodyweight_plus', 80_000)).toBe(1_000_000);
  expect(setVolume(set, 'assisted', 80_000)).toBe(600_000);
  expect(setVolume(set, 'assisted', null)).toBe(0);
  expect(setVolume({ ...set, kind: 'warmup' }, 'external', null)).toBe(0);
  expect(setVolume({ ...set, completedAt: null }, 'external', null)).toBe(0);
});

it('leaves suggested sets out of the summary', () => {
  const done = { weight: 100_000, reps: 5, kind: 'working', completedAt: 'x' } as const;
  const open = { ...done, completedAt: null };
  expect(
    summarize(
      [
        { loadMode: 'external', sets: [done, open] },
        { loadMode: 'external', sets: [open] },
      ],
      null,
    ),
  ).toEqual({ exercises: 1, sets: 1, open: 2, volume: 500_000 });
});

it('moves one row past its neighbour', () => {
  const rows = [1, 2, 3].map((position) => ({ id: String(position), fields: { position } }));
  const order = (index: number, direction: -1 | 1) => {
    const position = movedPosition(rows, index, direction);
    if (position === null) return null;
    return rows
      .map((row, at) => (at === index ? { ...row, fields: { position } } : row))
      .toSorted(byPosition)
      .map((row) => row.id)
      .join('');
  };
  expect(order(0, 1)).toBe('213');
  expect(order(2, -1)).toBe('132');
  expect(order(1, 1)).toBe('132');
  expect(order(1, -1)).toBe('213');
  expect(order(0, -1)).toBeNull();
  expect(order(2, 1)).toBeNull();
});

it('recognises every preset again', () => {
  for (const name of presetNames) expect(presetOf(trackingOf(name))).toBe(name);
  expect(presetOf({ metrics: ['kcal'], loadMode: 'external' })).toBeNull();
});
