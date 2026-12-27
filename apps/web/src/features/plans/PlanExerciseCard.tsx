import type { PlanExerciseFields, SetFields } from '@fit-track/contracts';
import { supersetLinks, valuesOf } from '@fit-track/domain';
import { Ellipsis, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { ArrangeButtons } from '../../components/ArrangeButtons.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import { useToast } from '../../components/toast.tsx';
import { Button, Card, useDraft } from '../../components/ui.tsx';
import type { PlanExercise } from '../../data/plans.ts';
import { formatSet } from '../../format.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { ValueKeypad } from '../workout/ValueKeypad.tsx';

export function PlanExerciseCard({ item, items }: { item: PlanExercise; items: PlanExercise[] }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { store } = useSession();
  const showToast = useToast();
  const [sheet, setSheet] = useState<'options' | 'values' | null>(null);
  const { id, fields } = item.row;
  const rows = items.map(({ row }) => row);
  const index = items.indexOf(item);
  const links = supersetLinks(rows, index);
  const exercise = item.exercise?.fields;
  const name = exercise?.name ?? t.unknownExercise;
  const update = (change: Partial<PlanExerciseFields>) =>
    void store.update('planExercises', id, change);
  const target = useDraft(fields.target, (value) => update({ target: value }));
  const note = useDraft(fields.note, (value) => update({ note: value }));
  const planned: SetFields = {
    ...valuesOf(fields),
    workoutExerciseId: '',
    position: 0,
    kind: 'working',
    note: '',
    completedAt: null,
    deletedAt: null,
  };

  function remove() {
    setSheet(null);
    update({ deletedAt: new Date().toISOString() });
    showToast({
      message: t.exerciseRemoved,
      action: { label: t.undo, run: () => update({ deletedAt: null }) },
    });
  }

  return (
    <section
      aria-label={name}
      className={`overflow-hidden rounded-3xl bg-surface ${links.previous ? 'mt-1' : 'mt-4'} ${links.previous || links.next ? 'border-l-4 border-accent' : ''}`}
    >
      <header className="flex items-start gap-2 pt-2 pr-2 pl-4">
        <div className="min-w-0 flex-1 pt-2">
          {links.next && !links.previous && (
            <p className="text-sm font-semibold text-accent">{t.superset}</p>
          )}
          <h2 className="text-lg font-bold break-words">{name}</h2>
        </div>
        <button
          type="button"
          aria-label={t.options(name)}
          onClick={() => setSheet('options')}
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted"
        >
          <Ellipsis aria-hidden className="size-6" />
        </button>
      </header>
      <div className="flex items-center gap-1 pr-4 pl-2">
        <StepButton
          label={t.fewerSets}
          disabled={fields.setCount <= 1}
          onClick={() => update({ setCount: fields.setCount - 1 })}
        >
          <Minus aria-hidden className="size-5" />
        </StepButton>
        <span aria-live="polite" className="min-w-16 text-center font-semibold tabular-nums">
          {t.setCount(fields.setCount)}
        </span>
        <StepButton
          label={t.moreSets}
          disabled={fields.setCount >= 20}
          onClick={() => update({ setCount: fields.setCount + 1 })}
        >
          <Plus aria-hidden className="size-5" />
        </StepButton>
        <input
          aria-label={t.target}
          placeholder={t.target}
          maxLength={120}
          className="min-h-12 min-w-0 flex-1 bg-transparent pl-2 placeholder:text-muted"
          {...target}
        />
      </div>
      {exercise && (
        <button
          type="button"
          onClick={() => setSheet('values')}
          className="flex min-h-12 w-full items-center justify-between gap-3 border-t border-line px-4 text-left"
        >
          <span className="text-muted">{t.plannedValues}</span>
          <span className="tabular-nums">{formatSet(planned, exercise, i18n)}</span>
        </button>
      )}
      {fields.note && <p className="px-4 pb-3 text-sm text-muted">{fields.note}</p>}

      {sheet === 'values' && exercise && (
        <Sheet title={`${name} · ${t.plannedValues}`} onClose={() => setSheet(null)}>
          <ValueKeypad
            fields={fields}
            recorded={exercise.metrics}
            onSave={update}
            onDone={(values) => {
              if (Object.keys(values).length > 0) update(values);
              setSheet(null);
            }}
          />
        </Sheet>
      )}
      {sheet === 'options' && (
        <Sheet title={name} onClose={() => setSheet(null)}>
          <textarea
            aria-label={t.planNote}
            placeholder={t.planNote}
            maxLength={5000}
            rows={3}
            className="block w-full rounded-2xl bg-surface p-4 placeholder:text-muted"
            {...note}
          />
          <Card className="mt-4 divide-y divide-line">
            <ArrangeButtons
              table="planExercises"
              rows={rows}
              index={index}
              supersets
              onDone={() => setSheet(null)}
            />
            <Button variant="danger" className="w-full rounded-none! text-left" onClick={remove}>
              {t.removeFromPlan}
            </Button>
          </Card>
        </Sheet>
      )}
    </section>
  );
}

function StepButton(props: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="grid size-12 place-items-center text-accent disabled:opacity-30"
    >
      {props.children}
    </button>
  );
}
