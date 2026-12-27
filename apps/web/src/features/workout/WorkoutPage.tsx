import type { WorkoutFields } from '@fit-track/contracts';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft } from 'lucide-react';
import { useToast } from '../../components/toast.tsx';
import { Button, Card, useDraft } from '../../components/ui.tsx';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { fromLocalInput, toLocalInput } from './local-time.ts';

const route = getRouteApi('/workouts/$workoutId');

export function WorkoutPage() {
  const { t } = useI18n();
  const { store } = useSession();
  const { workoutId } = route.useParams();
  // null means loaded but missing, undefined means still loading.
  const row = useLiveQuery(
    async () => (await store.db.workouts.get(workoutId)) ?? null,
    [store, workoutId],
  );

  if (row === undefined) return null;
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
      {row && row.fields.deletedAt === null ? (
        <WorkoutEditor key={workoutId} id={workoutId} fields={row.fields} />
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

function WorkoutEditor({ id, fields }: { id: string; fields: WorkoutFields }) {
  const { t } = useI18n();
  const { store } = useSession();
  const navigate = useNavigate();
  const showToast = useToast();
  const update = (change: Partial<WorkoutFields>) => void store.update('workouts', id, change);
  const name = useDraft(fields.name, (value) => update({ name: value }));
  const note = useDraft(fields.note, (value) => update({ note: value }));

  function finish() {
    update({ endedAt: new Date().toISOString() });
    void navigate({ to: '/' });
  }

  function remove() {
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
        {fields.endedAt === null && <Button onClick={finish}>{t.finish}</Button>}
      </header>
      <Card className="divide-y divide-line px-4">
        <input
          aria-label={t.name}
          placeholder={t.name}
          maxLength={120}
          className="min-h-16 w-full bg-transparent text-2xl font-bold placeholder:text-muted"
          {...name}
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
        <textarea
          aria-label={t.notes}
          placeholder={t.notes}
          maxLength={5000}
          rows={4}
          className="block w-full resize-y bg-transparent py-4 placeholder:text-muted"
          {...note}
        />
      </Card>
      <Card className="mt-6">
        <Button variant="danger" className="w-full" onClick={remove}>
          {t.deleteWorkout}
        </Button>
      </Card>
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
