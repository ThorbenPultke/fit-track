import { Link, useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, Plus } from 'lucide-react';
import { Card, Page } from '../../components/ui.tsx';
import { createPlan, loadPlans } from '../../data/plans.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { PlanSummary } from './PlanSummary.tsx';

export function PlansPage() {
  const { t } = useI18n();
  const { store } = useSession();
  const navigate = useNavigate();
  const plans = useLiveQuery(() => loadPlans(store), [store]);

  async function create() {
    await navigate({ to: '/plans/$planId', params: { planId: await createPlan(store) } });
  }

  return (
    <Page
      title={t.plans}
      actions={
        <button
          type="button"
          aria-label={t.newPlan}
          onClick={() => void create()}
          className="grid size-12 place-items-center rounded-full bg-accent text-on-accent"
        >
          <Plus aria-hidden className="size-6" />
        </button>
      }
    >
      {plans?.length === 0 && (
        <Card className="p-6 text-center">
          <p className="font-semibold">{t.noPlans}</p>
          <p className="text-muted">{t.noPlansHint}</p>
        </Card>
      )}
      <Card className="divide-y divide-line">
        {plans?.map((plan) => (
          <Link
            key={plan.row.id}
            to="/plans/$planId"
            params={{ planId: plan.row.id }}
            className="flex items-center gap-3 p-4 active:bg-canvas"
          >
            <PlanSummary plan={plan} />
            <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
          </Link>
        ))}
      </Card>
    </Page>
  );
}
