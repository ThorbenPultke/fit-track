import { prefills, type PlanFields, type Prefill } from '@fit-track/contracts';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, Ellipsis, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { ArrangeButtons } from '../../components/ArrangeButtons.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import { useToast } from '../../components/toast.tsx';
import { Button, Card, useDraft } from '../../components/ui.tsx';
import { addPlanExercises, duplicatePlan, loadPlans, type Plan } from '../../data/plans.ts';
import { startPlan } from '../../data/workouts.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { ExercisePicker } from '../exercises/ExercisePicker.tsx';
import { PlanExerciseCard } from './PlanExerciseCard.tsx';

const route = getRouteApi('/plans/$planId');

export function PlanPage() {
  const { t } = useI18n();
  const { store } = useSession();
  const { planId } = route.useParams();
  const plans = useLiveQuery(() => loadPlans(store), [store]);
  if (!plans) return null;
  const plan = plans.find((other) => other.row.id === planId);
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-8">
      {plan ? (
        <PlanEditor key={planId} plan={plan} plans={plans} />
      ) : (
        <>
          <BackButton />
          <p className="p-6 text-center text-muted">{t.planMissing}</p>
        </>
      )}
    </div>
  );
}

function BackButton() {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      aria-label={t.back}
      onClick={() => void navigate({ to: '/plans' })}
      className="grid size-12 place-items-center rounded-full bg-surface"
    >
      <ChevronLeft aria-hidden className="size-6" />
    </button>
  );
}

function PlanEditor({ plan, plans }: { plan: Plan; plans: Plan[] }) {
  const { t } = useI18n();
  const { store } = useSession();
  const navigate = useNavigate();
  const showToast = useToast();
  const prefillId = useId();
  const [sheet, setSheet] = useState<'picker' | 'options' | null>(null);
  const { id, fields } = plan.row;
  const title = fields.name || t.plan;
  const update = (change: Partial<PlanFields>) => void store.update('plans', id, change);
  const name = useDraft(fields.name, (value) => update({ name: value }));
  const note = useDraft(fields.note, (value) => update({ note: value }));

  async function start() {
    const workoutId = await startPlan(store, plan);
    await navigate({ to: '/workouts/$workoutId', params: { workoutId } });
  }

  async function duplicate() {
    setSheet(null);
    const planId = await duplicatePlan(store, plan, t.copyOf(title));
    await navigate({ to: '/plans/$planId', params: { planId } });
  }

  function remove() {
    setSheet(null);
    update({ deletedAt: new Date().toISOString() });
    showToast({
      message: t.planDeleted,
      action: { label: t.undo, run: () => update({ deletedAt: null }) },
    });
    void navigate({ to: '/plans' });
  }

  return (
    <>
      <header className="flex items-center gap-2 pb-4">
        <BackButton />
        <span className="flex-1" />
        <button
          type="button"
          aria-label={t.options(title)}
          onClick={() => setSheet('options')}
          className="grid size-12 place-items-center rounded-full bg-surface"
        >
          <Ellipsis aria-hidden className="size-6" />
        </button>
        <Button disabled={plan.exercises.length === 0} onClick={() => void start()}>
          {t.startPlan}
        </Button>
      </header>
      <input
        aria-label={t.name}
        placeholder={t.plan}
        maxLength={120}
        className="w-full bg-transparent px-1 text-3xl font-bold tracking-tight placeholder:text-muted"
        {...name}
      />
      {plan.exercises.map((item) => (
        <PlanExerciseCard key={item.row.id} item={item} items={plan.exercises} />
      ))}
      <button
        type="button"
        onClick={() => setSheet('picker')}
        className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-3xl bg-surface font-semibold text-accent"
      >
        <Plus aria-hidden className="size-6" />
        {t.addExercise}
      </button>
      <Card className="mt-6 divide-y divide-line px-4">
        <textarea
          aria-label={t.notes}
          placeholder={t.notes}
          maxLength={5000}
          rows={3}
          className="block w-full resize-y bg-transparent py-4 placeholder:text-muted"
          {...note}
        />
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4">
          <label htmlFor={prefillId}>{t.prefill}</label>
          <select
            id={prefillId}
            className="min-h-11 bg-surface text-muted"
            value={fields.prefill}
            onChange={(event) => update({ prefill: event.target.value as Prefill })}
          >
            {prefills.map((prefill) => (
              <option key={prefill} value={prefill}>
                {t.prefills[prefill]}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {sheet === 'picker' && (
        <ExercisePicker
          onAdd={(exerciseIds) => {
            setSheet(null);
            void addPlanExercises(store, plan, exerciseIds);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'options' && (
        <Sheet title={title} onClose={() => setSheet(null)}>
          <Card className="divide-y divide-line">
            <Button
              variant="plain"
              className="w-full rounded-none! text-left"
              onClick={() => void duplicate()}
            >
              {t.duplicate}
            </Button>
            <ArrangeButtons
              table="plans"
              rows={plans.map(({ row }) => row)}
              index={plans.indexOf(plan)}
              onDone={() => setSheet(null)}
            />
            <Button variant="danger" className="w-full rounded-none! text-left" onClick={remove}>
              {t.deletePlan}
            </Button>
          </Card>
        </Sheet>
      )}
    </>
  );
}
