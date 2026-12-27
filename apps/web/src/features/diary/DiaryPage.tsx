import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import { SyncIndicator } from '../../components/SyncIndicator.tsx';
import { Page } from '../../components/ui.tsx';
import { loadPlans, type Plan } from '../../data/plans.ts';
import { startPlan, startWorkout } from '../../data/workouts.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { StartSheet } from '../plans/StartSheet.tsx';
import { RecapBanner } from '../recap/RecapBanner.tsx';
import { DiaryList } from './DiaryList.tsx';

export function DiaryPage() {
  const { t } = useI18n();
  const { store } = useSession();
  const navigate = useNavigate();

  const [plans, setPlans] = useState<Plan[] | null>(null);

  async function choose() {
    const found = await loadPlans(store);
    const usable = found.filter((plan) => plan.exercises.length > 0);
    if (usable.length > 0) setPlans(usable);
    else await start(null);
  }

  async function start(plan: Plan | null) {
    const workoutId = plan ? await startPlan(store, plan) : await startWorkout(store);
    await navigate({ to: '/workouts/$workoutId', params: { workoutId } });
  }

  return (
    <Page
      title={t.diary}
      actions={
        <div className="flex gap-2">
          <Link
            to="/calendar"
            aria-label={t.calendar}
            className="grid size-12 place-items-center rounded-full bg-surface"
          >
            <CalendarDays aria-hidden className="size-6" />
          </Link>
          <button
            type="button"
            aria-label={t.startWorkout}
            onClick={() => void choose()}
            className="grid size-12 place-items-center rounded-full bg-accent text-on-accent active:scale-95"
          >
            <Plus aria-hidden className="size-6" />
          </button>
        </div>
      }
    >
      <div className="md:hidden">
        <SyncIndicator />
      </div>
      <RecapBanner />
      <DiaryList />
      {plans && (
        <StartSheet
          plans={plans}
          onStart={(plan) => void start(plan)}
          onClose={() => setPlans(null)}
        />
      )}
    </Page>
  );
}
