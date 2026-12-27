export type DateOrder = 'dmy' | 'mdy';

export interface ParsedDate {
  date: Date;
  /** False when the text only names a day. */
  hasTime: boolean;
}

const MONTHS = [
  ['jan'],
  ['feb'],
  ['mar', 'mär', 'mrz'],
  ['apr'],
  ['may', 'mai'],
  ['jun'],
  ['jul'],
  ['aug'],
  ['sep'],
  ['oct', 'okt'],
  ['nov'],
  ['dec', 'dez'],
];

const TIME = /(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(am|pm)?/i;

interface TimeOfDay {
  hours: number;
  minutes: number;
  seconds: number;
}

function parseTime(text: string): TimeOfDay | null {
  const match = TIME.exec(text);
  if (!match) return null;
  const [, h = '', m = '', s = '0', half] = match;
  let hours = Number(h);
  if (half) hours = (hours % 12) + (half.toLowerCase() === 'pm' ? 12 : 0);
  if (hours > 23 || Number(m) > 59 || Number(s) > 59) return null;
  return { hours, minutes: Number(m), seconds: Number(s) };
}

function parseDay(text: string, order: DateOrder): [number, number, number] | null {
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (iso) return [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  const numeric = /^(\d{1,2})[-/.] ?(\d{1,2})[-/.] ?(\d{4}|\d{2})$/.exec(text);
  if (numeric) {
    const [a, b, year] = [Number(numeric[1]), Number(numeric[2]), Number(numeric[3])];
    const fullYear = year < 100 ? 2000 + year : year;
    return order === 'dmy' ? [fullYear, b, a] : [fullYear, a, b];
  }
  const year = /\b\d{4}\b/.exec(text);
  const day = /\b\d{1,2}\b/.exec(text);
  const words = text.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  // Checks each word, because a weekday may come first.
  const month = words
    .map((word) => MONTHS.findIndex((names) => names.some((name) => word.startsWith(name))) + 1)
    .find((number) => number > 0);
  return year && day && month ? [Number(year[0]), month, Number(day[0])] : null;
}

/** Reads the date formats of common exports. Times without a zone are local times. */
export function parseDate(input: string, order: DateOrder, time = ''): ParsedDate | null {
  const text = input.replace(/\s+/g, ' ').trim();
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/.test(text)) {
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : { date, hasTime: true };
  }
  const day = parseDay(
    text
      .replace(TIME, '')
      .replace(/\b(at|um|uhr)\b/gi, '')
      .replace(/T$/, '')
      .replace(/^[\s,]+|[\s,]+$/g, ''),
    order,
  );
  if (!day) return null;
  const clock = parseTime(time) ?? parseTime(text);
  const [year, month, dayOfMonth] = day;
  // Noon keeps a day without a time on the same day in nearby time zones.
  const { hours, minutes, seconds } = clock ?? { hours: 12, minutes: 0, seconds: 0 };
  const date = new Date(year, month - 1, dayOfMonth, hours, minutes, seconds);
  // JavaScript turns 31 February into March.
  const valid = date.getMonth() === month - 1 && date.getDate() === dayOfMonth && year >= 1970;
  return valid ? { date, hasTime: clock !== null } : null;
}

/** An end may be a full date or only a time, which can be after midnight. */
export function parseEnd(input: string, start: Date, order: DateOrder): Date | null {
  const full = parseDate(input, order);
  if (full?.hasTime) return full.date;
  const clock = parseTime(input);
  if (!clock) return null;
  const end = new Date(start);
  end.setHours(clock.hours, clock.minutes, clock.seconds);
  if (end < start) end.setDate(end.getDate() + 1);
  return end;
}

/** Tells 27/12 from 12/27. Null when the dates do not show it, such as 05/06. */
export function detectDateOrder(samples: string[]): DateOrder | 'not_needed' | null {
  let needed = false;
  for (const sample of samples) {
    const [, a, separator, b] = /^\s*(\d{1,2})([-/.]) ?(\d{1,2})[-/.]/.exec(sample) ?? [];
    if (!separator) continue;
    needed = true;
    if (separator === '.' || Number(a) > 12) return 'dmy';
    if (Number(b) > 12) return 'mdy';
  }
  return needed ? null : 'not_needed';
}

/** Reads 62.5, 62,5, 1.234,5 and 60 kg. Undefined for text that is not a number. */
export function parseNumber(input: string): number | undefined {
  let text = input.replace(/[\s']/g, '').replace(/[a-z]+\.?$/i, '');
  const comma = text.lastIndexOf(',');
  const dot = text.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) text = text.replaceAll(comma > dot ? '.' : ',', '');
  text = text.replace(',', '.');
  return /^[-−]?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text.replace('−', '-')) : undefined;
}

/** Seconds from 90, 1:30, 1:05:00, "1h 5m" or "45 min". Plain numbers are in `unit` seconds. */
export function parseDuration(input: string, unit = 1): number | undefined {
  const text = input.trim().toLowerCase();
  if (/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(text)) {
    return Math.round(text.split(':').reduce((total, part) => total * 60 + Number(part), 0));
  }
  const parts = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(h|std|m|s)[a-z]*\.?/g)];
  if (parts.length > 0) {
    const seconds = { h: 3600, std: 3600, m: 60, s: 1 };
    return Math.round(
      parts.reduce(
        (total, [, amount = '', name]) =>
          total + Number(amount.replace(',', '.')) * seconds[name as keyof typeof seconds],
        0,
      ),
    );
  }
  const value = parseNumber(text);
  return value === undefined || value < 0 ? undefined : Math.round(value * unit);
}
