import { formatClock, type Measure, type PeriodUnit, type totalNames } from '@fit-track/domain';
import { formatDistance, formatWeight } from '../../format.ts';
import { useI18n } from '../../i18n.ts';

type Total = (typeof totalNames)[number];

export function useFormats() {
  const { t, locale } = useI18n();
  const number = (value: number) => new Intl.NumberFormat(locale).format(Math.round(value));

  const total = (name: Total, value: number) => {
    if (name === 'volume') return formatWeight(value, locale, 0);
    if (name === 'duration') {
      const minutes = Math.round(value / 60);
      return t.hours(Math.floor(minutes / 60), minutes % 60);
    }
    return name === 'workouts' ? t.workoutCount(value) : t.setCount(value);
  };
  const measure = (name: Measure, value: number) => {
    if (name === 'reps') return t.repCount(value);
    if (name === 'duration') return formatClock(value);
    if (name === 'distance') return formatDistance(value, locale);
    if (name === 'kcal') return `${number(value)} kcal`;
    return formatWeight(value, locale, name === 'volume' ? 0 : 1);
  };
  const day = (date: Date | string) =>
    new Date(date).toLocaleDateString(locale, { dateStyle: 'medium' });
  const period = (start: Date, unit: PeriodUnit) =>
    unit === 'week'
      ? t.weekOf(start.toLocaleDateString(locale, { day: 'numeric', month: 'short' }))
      : start.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
  return { number, total, measure, day, period };
}
