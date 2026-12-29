/**
 * Calendar days as "2026-12-31". The server may run in another time zone than the user, so days are
 * worked out for the zone of the agent and then handled as plain dates.
 */

const formats = new Map<string, Intl.DateTimeFormat>();

function formatOf(timeZone: string): Intl.DateTimeFormat {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    formats.set(timeZone, format);
  }
  return format;
}

export function localTime(instant: string | Date, timeZone: string) {
  const parts = Object.fromEntries(
    formatOf(timeZone)
      .formatToParts(new Date(instant))
      .map(({ type, value }) => [type, value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

const utc = (date: string) => new Date(`${date}T00:00:00Z`);

export function addDays(date: string, days: number): string {
  const moved = utc(date);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

export const weekday = (date: string) =>
  utc(date).toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' });

/** First day of the week or month. Weeks start on Monday. */
export function startOf(date: string, unit: 'week' | 'month'): string {
  if (unit === 'month') return `${date.slice(0, 7)}-01`;
  return addDays(date, -((utc(date).getUTCDay() + 6) % 7));
}

export function nextStart(start: string, unit: 'week' | 'month'): string {
  return unit === 'week' ? addDays(start, 7) : startOf(addDays(start, 31), 'month');
}
