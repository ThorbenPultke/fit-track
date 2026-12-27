import { Plus } from 'lucide-react';
import { Sheet } from '../../components/Sheet.tsx';
import { Card } from '../../components/ui.tsx';
import { byLastUse, type Plan } from '../../data/plans.ts';
import { useI18n } from '../../i18n.ts';
import { PlanSummary } from './PlanSummary.tsx';

/** Starts a workout from a plan or an empty one. `onStart` gets null for the empty one. */
export function StartSheet(props: {
  plans: Plan[];
  onStart: (plan: Plan | null) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Sheet title={t.startWorkout} onClose={props.onClose}>
      <button
        type="button"
        onClick={() => props.onStart(null)}
        className="mb-3 flex min-h-14 w-full items-center gap-3 rounded-3xl bg-surface px-4 font-semibold text-accent"
      >
        <Plus aria-hidden className="size-6" />
        {t.emptyWorkout}
      </button>
      <Card className="divide-y divide-line">
        {byLastUse(props.plans).map((plan) => (
          <button
            key={plan.row.id}
            type="button"
            onClick={() => props.onStart(plan)}
            className="flex w-full p-4 text-left active:bg-canvas"
          >
            <PlanSummary plan={plan} />
          </button>
        ))}
      </Card>
    </Sheet>
  );
}
