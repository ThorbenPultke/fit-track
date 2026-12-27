import type { ExerciseFields } from '@fit-track/contracts';
import { formatClock, type SetValues } from '@fit-track/domain';
import type { useI18n } from './i18n.ts';

type I18n = ReturnType<typeof useI18n>;

function unit(value: number, name: string, locale: string, digits = 2) {
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: name,
    maximumFractionDigits: digits,
  }).format(value);
}

export const formatWeight = (grams: number, locale: string, digits?: number) =>
  unit(grams / 1000, 'kilogram', locale, digits);

export const formatDistance = (metres: number, locale: string) =>
  unit(metres / 1000, 'kilometer', locale);

/** For example "80 kg × 8". Values that the exercise type does not use stay hidden. */
export function formatSet(
  set: SetValues,
  { metrics, loadMode }: Pick<ExerciseFields, 'metrics' | 'loadMode'>,
  { t, locale }: I18n,
): string {
  const value = (metric: (typeof metrics)[number]) =>
    metrics.includes(metric) ? set[metric] : null;
  const weight = value('weight');
  const reps = value('reps');
  const duration = value('duration');
  const distance = value('distance');
  const kcal = value('kcal');
  const sign = { bodyweight_plus: '+', assisted: '−', external: '', bodyweight: '' }[loadMode];
  // Zero extra weight is an ordinary set with body weight.
  const load = weight === null || (sign && weight === 0) ? '' : sign + formatWeight(weight, locale);

  const parts = [
    load && reps !== null ? `${load} × ${reps}` : load || (reps !== null ? t.repCount(reps) : ''),
    duration === null ? '' : formatClock(duration),
    distance === null ? '' : formatDistance(distance, locale),
    kcal === null ? '' : `${kcal} kcal`,
  ];
  return parts.filter(Boolean).join(' · ') || '–';
}
