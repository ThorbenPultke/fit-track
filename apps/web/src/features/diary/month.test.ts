import { expect, it } from 'vitest';
import { dayKey, monthGrid } from './month.ts';

it('starts weeks on Monday', () => {
  // 1 December 2026 is a Tuesday, 1 February 2026 a Sunday, 1 June 2026 a Monday.
  expect(monthGrid(2026, 11).findIndex(Boolean)).toBe(1);
  expect(monthGrid(2026, 1).findIndex(Boolean)).toBe(6);
  expect(monthGrid(2026, 5).findIndex(Boolean)).toBe(0);
});

it('knows how long months are', () => {
  expect(monthGrid(2028, 1).filter(Boolean)).toHaveLength(29);
  const last = monthGrid(2026, 11).at(-1);
  expect(last && dayKey(last)).toBe('2026-12-31');
});
