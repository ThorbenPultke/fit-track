export type PeriodUnit = 'week' | 'month';

/** First moment of the local week or month. Weeks start on Monday. */
export function periodStart(date: Date, unit: PeriodUnit): Date {
  return unit === 'month'
    ? new Date(date.getFullYear(), date.getMonth(), 1)
    : new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
}

/** Moves by calendar units, so a week with a clock change stays one week. */
export function addPeriods(start: Date, unit: PeriodUnit, count: number): Date {
  const [year, month, day] = [start.getFullYear(), start.getMonth(), start.getDate()];
  return unit === 'month'
    ? new Date(year, month + count, 1)
    : new Date(year, month, day + 7 * count);
}

/** Every period between two dates, both included, also those in which nothing happened. */
export function periodsBetween(from: Date, to: Date, unit: PeriodUnit): Date[] {
  const periods: Date[] = [];
  for (let at = periodStart(from, unit); at <= to; at = addPeriods(at, unit, 1)) periods.push(at);
  return periods;
}

/** The largest number of weeks in a row with at least one of the dates. */
export function longestWeekStreak(dates: Date[]): number {
  const weeks = [...new Set(dates.map((date) => periodStart(date, 'week').getTime()))].sort(
    (a, b) => a - b,
  );
  let longest = 0;
  let current = 0;
  weeks.forEach((week, index) => {
    const previous = weeks[index - 1];
    const follows =
      previous !== undefined && addPeriods(new Date(previous), 'week', 1).getTime() === week;
    current = follows ? current + 1 : 1;
    longest = Math.max(longest, current);
  });
  return longest;
}
