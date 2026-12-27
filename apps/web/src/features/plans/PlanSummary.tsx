import type { Plan } from '../../data/plans.ts';
import { useI18n } from '../../i18n.ts';

const VISIBLE_EXERCISES = 4;

export function PlanSummary({ plan }: { plan: Plan }) {
  const { t, locale } = useI18n();
  const { row, exercises, lastUsed } = plan;
  const names = exercises
    .slice(0, VISIBLE_EXERCISES)
    .map(({ exercise }) => exercise?.fields.name ?? t.unknownExercise);
  const hidden = exercises.length - VISIBLE_EXERCISES;
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-lg font-semibold">{row.fields.name || t.plan}</span>
      <span className="line-clamp-2">
        {names.length > 0 ? names.join(', ') : t.emptyPlan}
        {hidden > 0 && ` ${t.moreExercises(hidden)}`}
      </span>
      <span className="block text-sm text-muted">
        {lastUsed
          ? t.lastUsed(new Date(lastUsed).toLocaleDateString(locale, { dateStyle: 'medium' }))
          : t.neverUsed}
      </span>
    </span>
  );
}
