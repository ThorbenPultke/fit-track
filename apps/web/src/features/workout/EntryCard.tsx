import { Link } from '@tanstack/react-router';
import type { SetFields } from '@fit-track/contracts';
import { supersetLinks, valuesOf } from '@fit-track/domain';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Ellipsis, Plus, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Sheet } from '../../components/Sheet.tsx';
import { useToast } from '../../components/toast.tsx';
import { Button, Card, useDraft } from '../../components/ui.tsx';
import { change } from '../../data/local-store.ts';
import { DEFAULT_REST_SECONDS, restTimer } from '../../data/rest-timer.ts';
import { addSet, isFilled, lastPerformance, type Entry, type SetRow } from '../../data/workouts.ts';
import { formatSet } from '../../format.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { ArrangeButtons } from '../../components/ArrangeButtons.tsx';
import { ExerciseForm } from '../exercises/ExerciseForm.tsx';
import { useHintText } from '../coach/use-hint-text.ts';
import type { WorkoutHints } from '../coach/use-workout-hints.ts';
import { SetSheet } from './SetSheet.tsx';

const fallback = { metrics: ['weight', 'reps'], loadMode: 'external' } as const;

export function EntryCard(props: {
  entry: Entry;
  /** All exercises of the workout in order. */
  entries: Entry[];
  workout: { id: string; startedAt: string; running: boolean };
  hints: WorkoutHints | null;
}) {
  const { entry, entries, workout, hints } = props;
  const i18n = useI18n();
  const { t, locale } = i18n;
  const { store } = useSession();
  const showToast = useToast();
  const [openSet, setOpenSet] = useState<string | null>(null);
  const [menu, setMenu] = useState<'options' | 'exercise' | null>(null);
  const { exerciseId, note } = entry.row.fields;
  const exercise = entry.exercise?.fields;
  const links = supersetLinks(
    entries.map((other) => other.row),
    entries.indexOf(entry),
  );
  const tracking = exercise ?? { ...fallback, metrics: [...fallback.metrics] };
  const name = exercise?.name ?? t.unknownExercise;
  const last = useLiveQuery(
    () => lastPerformance(store, exerciseId, { id: workout.id, startedAt: workout.startedAt }),
    [store, exerciseId, workout.id, workout.startedAt],
  );

  const hint = hints?.byExercise.get(exerciseId);
  const describeHint = useHintText();

  const update = (set: SetRow, fields: Partial<SetFields>) =>
    void store.update('sets', set.id, fields);

  function confirm(set: SetRow, fields: Partial<SetFields> = {}) {
    const values = valuesOf({ ...set.fields, ...fields });
    // Following sets without any values take over the ones just entered.
    const empty = entry.sets
      .slice(entry.sets.indexOf(set) + 1)
      .filter(
        (next) =>
          next.fields.completedAt === null &&
          Object.values(valuesOf(next.fields)).every((value) => value === null),
      );
    void store.write([
      change('sets', set.id, { ...fields, completedAt: new Date().toISOString() }),
      ...empty.map((next) => change('sets', next.id, values)),
    ]);
    // In a superset the rest comes after the last exercise.
    if (workout.running && !links.next) {
      restTimer.start(workout.id, exercise?.restSeconds ?? DEFAULT_REST_SECONDS);
    }
  }

  function toggle(set: SetRow) {
    if (set.fields.completedAt !== null) update(set, { completedAt: null });
    else if (isFilled(set.fields, tracking.metrics)) confirm(set);
    else setOpenSet(set.id);
  }

  function remove(table: 'sets' | 'workoutExercises', id: string, message: string) {
    setOpenSet(null);
    setMenu(null);
    void store.write([change(table, id, { deletedAt: new Date().toISOString() })]);
    showToast({
      message,
      action: {
        label: t.undo,
        run: () => void store.write([change(table, id, { deletedAt: null })]),
      },
    });
  }

  const labels = setLabels(entry.sets, t.kindShort);
  const editedIndex = entry.sets.findIndex((set) => set.id === openSet);
  const edited = entry.sets[editedIndex];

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
          {entry.row.fields.target && <p className="font-medium">{entry.row.fields.target}</p>}
          {last && (
            <p className="line-clamp-2 text-sm text-muted">
              {t.lastTime(
                new Date(last.startedAt).toLocaleDateString(locale, {
                  day: 'numeric',
                  month: 'short',
                }),
              )}
              : {last.sets.map((set) => formatSet(set.fields, tracking, i18n)).join(', ')}
            </p>
          )}
          {hint && hints && !exercise?.hintsOff && (
            <p className="proposed mt-2 flex items-start gap-1.5 rounded-2xl px-3 py-2 text-sm">
              <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />
              <span>
                <span className="font-semibold">{describeHint(hint, hints.history).title}</span>
                <span className="text-muted"> {describeHint(hint, hints.history).text}</span>
              </span>
            </p>
          )}
          {exercise?.note && <Note text={exercise.note} />}
          {note && <Note text={note} />}
        </div>
        <button
          type="button"
          aria-label={t.options(name)}
          onClick={() => setMenu('options')}
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted"
        >
          <Ellipsis aria-hidden className="size-6" />
        </button>
      </header>
      <ul className="mt-1">
        {entry.sets.map((set, index) => {
          const label = labels[index] ?? '';
          const done = set.fields.completedAt !== null;
          return (
            <li key={set.id} className="flex items-center">
              <button
                type="button"
                aria-label={t.setDone(label)}
                aria-pressed={done}
                onClick={() => toggle(set)}
                className="grid h-13 w-16 shrink-0 place-items-center"
              >
                <span
                  className={`grid size-9 place-items-center rounded-full border-2 font-semibold tabular-nums ${done ? 'border-accent bg-accent text-on-accent' : 'border-muted text-muted'}`}
                >
                  {done ? <Check aria-hidden className="size-5" strokeWidth={3} /> : label}
                </span>
              </button>
              <button
                type="button"
                aria-label={t.editSet(label)}
                aria-describedby={`${set.id}-value`}
                onClick={() => setOpenSet(set.id)}
                className="flex min-h-13 min-w-0 flex-1 items-center gap-3 pr-4 text-left"
              >
                <span
                  id={`${set.id}-value`}
                  className={`shrink-0 text-lg tabular-nums ${done ? 'font-semibold' : 'text-muted'}`}
                >
                  {formatSet(set.fields, tracking, i18n)}
                </span>
                <span className="truncate text-sm text-muted">
                  {set.fields.kind !== 'working' && t.kinds[set.fields.kind]}
                  {set.fields.kind !== 'working' && set.fields.note && ' · '}
                  {set.fields.note}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => void addSet(store, entry)}
        className="flex min-h-13 w-full items-center font-semibold text-accent"
      >
        <span className="grid w-16 place-items-center">
          <Plus aria-hidden className="size-6" />
        </span>
        {t.addSet}
      </button>

      {edited && (
        <SetSheet
          key={edited.id}
          title={`${name} · ${t.set(labels[editedIndex] ?? '')}`}
          set={edited}
          exercise={tracking}
          onSave={(fields) => update(edited, fields)}
          onDone={(fields) => {
            const values = { ...edited.fields, ...fields };
            if (edited.fields.completedAt !== null) {
              if (Object.keys(fields).length > 0) update(edited, fields);
            } else if (isFilled(values, tracking.metrics)) confirm(edited, fields);
            setOpenSet(null);
          }}
          onDelete={() => remove('sets', edited.id, t.setDeleted)}
          onClose={() => setOpenSet(null)}
        />
      )}
      {menu === 'options' && (
        <EntryOptions
          entry={entry}
          entries={entries}
          name={name}
          onEdit={() => setMenu('exercise')}
          onRemove={() => remove('workoutExercises', entry.row.id, t.exerciseRemoved)}
          onClose={() => setMenu(null)}
        />
      )}
      {menu === 'exercise' && entry.exercise && (
        <ExerciseForm exercise={entry.exercise} onClose={() => setMenu(null)} />
      )}
    </section>
  );
}

/** Numbers count only working and drop sets; warm-ups get a letter. */
function setLabels(sets: SetRow[], short: { warmup: string; drop: string }): string[] {
  let number = 0;
  return sets.map(({ fields }) => {
    if (fields.kind === 'warmup') return short.warmup;
    number += 1;
    return String(number);
  });
}

function Note({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      className={`block w-full pt-1 text-left text-sm whitespace-pre-line text-muted ${open ? '' : 'line-clamp-2'}`}
    >
      {text}
    </button>
  );
}

function EntryOptions(props: {
  entry: Entry;
  entries: Entry[];
  name: string;
  onEdit: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { entry, entries, name, onEdit, onRemove, onClose } = props;
  const { t } = useI18n();
  const { store } = useSession();
  const note = useDraft(
    entry.row.fields.note,
    (value) => void store.update('workoutExercises', entry.row.id, { note: value }),
  );
  return (
    <Sheet title={name} onClose={onClose}>
      <textarea
        aria-label={t.noteToday}
        placeholder={t.noteToday}
        maxLength={5000}
        rows={3}
        className="block w-full rounded-2xl bg-surface p-4 placeholder:text-muted"
        {...note}
      />
      <Card className="mt-4 divide-y divide-line">
        <ArrangeButtons
          table="workoutExercises"
          rows={entries.map((other) => other.row)}
          index={entries.indexOf(entry)}
          supersets
          onDone={onClose}
        />
        <Link
          to="/statistics/exercises/$id"
          params={{ id: entry.row.fields.exerciseId }}
          className="flex min-h-11 items-center px-5 font-semibold text-accent"
        >
          {t.statistics}
        </Link>
        {entry.exercise && (
          <Button variant="plain" className="w-full rounded-none! text-left" onClick={onEdit}>
            {t.editExercise}
          </Button>
        )}
        <Button variant="danger" className="w-full rounded-none! text-left" onClick={onRemove}>
          {t.removeExercise}
        </Button>
      </Card>
    </Sheet>
  );
}
