import { addPeriods, periodStart, type PeriodUnit, type PerformedWorkout } from '@fit-track/domain';
import { useState } from 'react';

export const ranges = ['quarter', 'year', 'all'] as const;
export type Range = (typeof ranges)[number];

const STORAGE_KEY = 'fit-track-range';

/** Kept while changing between the pages. */
export function useRange() {
  const [range, setRange] = useState<Range>(
    () => ranges.find((name) => name === sessionStorage.getItem(STORAGE_KEY)) ?? 'quarter',
  );
  return [
    range,
    (next: Range) => {
      sessionStorage.setItem(STORAGE_KEY, next);
      setRange(next);
    },
  ] as const;
}

export interface Slice {
  unit: PeriodUnit;
  from: Date;
  to: Date;
  workouts: PerformedWorkout[];
}

/** Whole weeks or months up to today: 13 weeks, 12 months, or everything. */
export function sliceOf(workouts: PerformedWorkout[], range: Range, today: Date): Slice {
  const unit = range === 'quarter' ? 'week' : 'month';
  const first = workouts[0] ? new Date(workouts[0].startedAt) : today;
  const from =
    range === 'all'
      ? periodStart(first, unit)
      : addPeriods(periodStart(today, unit), unit, range === 'quarter' ? -12 : -11);
  const start = from.toISOString();
  return { unit, from, to: today, workouts: workouts.filter((one) => one.startedAt >= start) };
}
