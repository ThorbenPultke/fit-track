import type { Metric } from '@fit-track/contracts';

const MAX: Record<Metric, number> = {
  weight: 1_000_000,
  reps: 10_000,
  duration: 359_999,
  distance: 1_000_000,
  kcal: 20_000,
};

/** Weight and distance are typed in kilograms and kilometres. */
const FACTOR: Record<Metric, number> = {
  weight: 1000,
  reps: 1,
  duration: 1,
  distance: 1000,
  kcal: 1,
};

/** What one press of the plus or minus key changes, in stored units. */
export const STEP: Record<Metric, number> = {
  weight: 2500,
  reps: 1,
  duration: 15,
  distance: 100,
  kcal: 10,
};

export const hasDecimals = (metric: Metric) => FACTOR[metric] > 1;

export function clampValue(metric: Metric, value: number): number {
  return Math.min(Math.max(Math.round(value), 0), MAX[metric]);
}

/** Text for an input field. */
export function toInput(metric: Metric, value: number | null, locale: string): string {
  if (value === null) return '';
  if (metric === 'duration') return formatClock(value);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3, useGrouping: false }).format(
    value / FACTOR[metric],
  );
}

/** Returns null for an empty field and undefined for text that is not a valid value. */
export function parseInput(metric: Metric, input: string): number | null | undefined {
  const text = input.trim();
  if (text === '') return null;
  const value = metric === 'duration' ? parseClock(text) : parseDecimal(text, hasDecimals(metric));
  if (value === undefined) return undefined;
  const stored = Math.round(value * FACTOR[metric]);
  return stored <= MAX[metric] ? stored : undefined;
}

function parseDecimal(text: string, decimals: boolean): number | undefined {
  const pattern = decimals ? /^\d+([.,]\d*)?$|^[.,]\d+$/ : /^\d+$/;
  return pattern.test(text) ? Number(text.replace(',', '.')) : undefined;
}

/** Digits fill up from the right, like on a microwave: 130 is 1:30, and 90 stays 90 seconds. */
function parseClock(text: string): number | undefined {
  if (/^\d+$/.test(text)) {
    const digits = Number(text);
    return (
      Math.floor(digits / 10_000) * 3600 + (Math.floor(digits / 100) % 100) * 60 + (digits % 100)
    );
  }
  if (!/^\d+(:\d{1,2}){1,2}$/.test(text)) return undefined;
  return text.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

/** 90 becomes 1:30, 3700 becomes 1:01:40. */
export function formatClock(seconds: number): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}`
    : `${minutes}:${pad(seconds % 60)}`;
}
