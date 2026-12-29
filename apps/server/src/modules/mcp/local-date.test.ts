import { expect, it } from 'vitest';
import { addDays, localTime, nextStart, startOf, weekday } from './local-date.ts';

it('uses the day of the user, not of the server', () => {
  const instant = '2026-12-31T23:30:00.000Z';
  expect(localTime(instant, 'Europe/Berlin')).toEqual({ date: '2027-01-01', time: '00:30' });
  expect(localTime(instant, 'America/New_York')).toEqual({ date: '2026-12-31', time: '18:30' });
});

it('handles weeks and months across clock changes and years', () => {
  expect(weekday('2026-12-29')).toBe('Tuesday');
  expect(startOf('2027-01-03', 'week')).toBe('2026-12-28');
  expect(startOf('2026-12-28', 'week')).toBe('2026-12-28');
  expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
  expect(nextStart('2026-01-01', 'month')).toBe('2026-02-01');
  expect(nextStart('2026-02-01', 'month')).toBe('2026-03-01');
  expect(nextStart('2026-12-01', 'month')).toBe('2027-01-01');
});
