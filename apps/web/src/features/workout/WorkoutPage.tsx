import type { WorkoutFields } from '@fit-track/contracts';
import { formatClock, parseInput, toInput } from '@fit-track/domain';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, Plus } from 'lucide-react';
import { useState } from 'react';
import { useSeconds, useWideScreen } from '../../components/hooks.ts';
import { useToast } from '../../components/toast.tsx';
import { Button, Card, useDraft } from '../../components/ui.tsx';
import { restTimer } from '../../data/rest-timer.ts';
import {
  addExercises,
  finishWorkout,
  loadEntries,
  type Entry,
  type WorkoutRow,
} from '../../data/workouts.ts';
import { planFromWorkout } from '../../data/plans.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { useHintText } from '../coach/use-hint-text.ts';
import { useWorkoutHints } from '../coach/use-workout-hints.ts';
import { DiaryList } from '../diary/DiaryList.tsx';
import { ExercisePicker } from '../exercises/ExercisePicker.tsx';
import { EntryCard } from './EntryCard.tsx';
import { FinishSheet } from './FinishSheet.tsx';
import { fromLocalInput, toLocalInput } from './local-time.ts';

const route = getRouteApi('/workouts/$workoutId');

export function WorkoutPage() {
  const { t } = useI18n();
  const wide = useWideScreen();
  const { workoutId } = route.useParams();
  const page = <Workout key={workoutId} id={workoutId} />;
  if (!wide) return page;
  return (
    <div className="grid grid-cols-[22rem_minmax(0,1fr)]">
      <aside
        aria-label={t.diary}
        className="sticky top-0 h-dvh overflow-y-auto border-r border-line px-4 pt-6 pb-8"
      >
        <DiaryList selectedId={workoutId} />
      </aside>
      {page}
    </div>
  );
}

function Workout({ id }: { id: string }) {
  const { t } = useI18n();
  const { store } = useSession();
  // null means loaded but missing, undefined means still loading.
  const data = useLiveQuery(async () => {
    const [row, entries] = await Promise.all([store.db.workouts.get(id), loadEntries(store, [id])]);
    return row?.fields.deletedAt === null ? { row, entries: entries.get(id) ?? [] } : null;
  }, [store, id]);

  if (data === undefined) return null;
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-8">
      {data ? (
        <WorkoutEditor workout={data.row} entries={data.entries} />
      ) : (
        <>
          <BackButton />
          <p className="p-6 text-center text-muted">{t.workoutMissing}</p>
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
      onClick={() => void navigate({ to: '/' })}
      className="grid size-12 place-items-center rounded-full bg-surface"
    >
      <ChevronLeft aria-hidden className="size-6" />
    </button>
  );
}

function Elapsed({ since }: { since: string }) {
  const seconds = useSeconds() - Math.floor(Date.parse(since) / 1000);
  return (
    <span className="text-lg font-semibold text-muted tabular-nums">
      {formatClock(Math.max(0, seconds))}
    </span>
  );
}

function WorkoutEditor({ workout, entries }: { workout: WorkoutRow; entries: Entry[] }) {
  const { t, locale } = useI18n();
  const { store } = useSession();
  const navigate = useNavigate();
  const showToast = useToast();
  const [sheet, setSheet] = useState<'picker' | 'finish' | null>(null);
  const { id, fields } = workout;
  const running = fields.endedAt === null;
  const update = (change: Partial<WorkoutFields>) => void store.update('workouts', id, change);
  const name = useDraft(fields.name, (value) => update({ name: value }));
  const note = useDraft(fields.note, (value) => update({ note: value }));
  const bodyWeight = useDraft(toInput('weight', fields.bodyWeight ?? null, locale), (value) => {
    const weight = parseInput('weight', value);
    if (weight !== undefined) update({ bodyWeight: weight });
  });

  const hints = useWorkoutHints(running);
  const describeHint = useHintText();

  function stopTimer() {
    if (restTimer.get()?.workoutId === id) restTimer.stop();
  }

  async function finish(choice: { endedAt: string; confirmOpen: boolean }) {
    stopTimer();
    await finishWorkout(store, id, entries, choice);
    await navigate({ to: '/' });
  }

  async function saveAsPlan() {
    const planId = await planFromWorkout(store, fields.name || t.untitled, entries);
    await navigate({ to: '/plans/$planId', params: { planId } });
  }

  function remove() {
    stopTimer();
    update({ deletedAt: new Date().toISOString() });
    showToast({
      message: t.workoutDeleted,
      action: { label: t.undo, run: () => update({ deletedAt: null }) },
    });
    void navigate({ to: '/' });
  }

  return (
    <>
      <header className="flex items-center justify-between pb-4">
        <BackButton />
        {running && (
          <>
            <Elapsed since={fields.startedAt} />
            <Button onClick={() => setSheet('finish')}>{t.finish}</Button>
          </>
        )}
      </header>
      <input
        aria-label={t.name}
        placeholder={t.untitled}
        maxLength={120}
        className="w-full bg-transparent px-1 text-3xl font-bold tracking-tight placeholder:text-muted"
        {...name}
      />
      {hints?.general.map((hint) => {
        const { title, text } = describeHint(hint, hints.history);
        return (
          <Card key={hint.kind} className="proposed mt-4 p-4">
            <p className="font-semibold">{title}</p>
            <p className="text-sm text-muted">{text}</p>
          </Card>
        );
      })}
      {entries.map((entry) => (
        <EntryCard
          key={entry.row.id}
          entry={entry}
          entries={entries}
          workout={{ id, startedAt: fields.startedAt, running }}
          hints={hints}
        />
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
        <TimeField
          label={t.start}
          value={fields.startedAt}
          onChange={(value) => value && update({ startedAt: value })}
        />
        <TimeField
          label={t.end}
          value={fields.endedAt}
          onChange={(value) => update({ endedAt: value })}
        />
        <label className="flex min-h-14 items-center justify-between gap-4">
          {t.bodyWeight}
          <input
            inputMode="decimal"
            autoComplete="off"
            placeholder="–"
            aria-invalid={parseInput('weight', bodyWeight.value) === undefined}
            className="min-h-11 w-24 bg-transparent text-right text-muted aria-invalid:text-danger"
            {...bodyWeight}
          />
        </label>
      </Card>
      <Card className="mt-6 divide-y divide-line">
        {entries.length > 0 && (
          <Button
            variant="plain"
            className="w-full rounded-none!"
            onClick={() => void saveAsPlan()}
          >
            {t.saveAsPlan}
          </Button>
        )}
        <Button variant="danger" className="w-full rounded-none!" onClick={remove}>
          {t.deleteWorkout}
        </Button>
      </Card>

      {sheet === 'picker' && (
        <ExercisePicker
          onAdd={(exerciseIds) => {
            setSheet(null);
            void addExercises(store, { id, startedAt: fields.startedAt }, exerciseIds);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'finish' && (
        <FinishSheet
          workout={workout}
          entries={entries}
          onFinish={(choice) => void finish(choice)}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}

function TimeField(props: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <label className="flex min-h-14 items-center justify-between gap-4">
      {props.label}
      <input
        type="datetime-local"
        className="min-h-11 bg-transparent text-right text-muted"
        value={props.value ? toLocalInput(props.value) : ''}
        onChange={(event) => props.onChange(fromLocalInput(event.target.value))}
      />
    </label>
  );
}
