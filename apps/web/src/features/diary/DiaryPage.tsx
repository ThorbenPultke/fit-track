import { Link, useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus } from 'lucide-react';
import { SyncIndicator } from '../../components/SyncIndicator.tsx';
import { Card, Page, SectionTitle } from '../../components/ui.tsx';
import type { LocalRow } from '../../data/local-store.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';

type WorkoutRow = LocalRow<'workouts'>;

export function DiaryPage() {
  const { t, locale } = useI18n();
  const { store } = useSession();
  const navigate = useNavigate();
  const workouts = useLiveQuery(
    () =>
      store.db.workouts
        .orderBy('fields.startedAt')
        .reverse()
        .filter((row) => row.fields.deletedAt === null)
        .toArray(),
    [store],
  );

  async function start() {
    const workoutId = await store.create('workouts', {
      name: '',
      note: '',
      startedAt: new Date().toISOString(),
      endedAt: null,
      deletedAt: null,
    });
    await navigate({ to: '/workouts/$workoutId', params: { workoutId } });
  }

  const monthFormat = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });
  const months = Object.entries(
    Object.groupBy(workouts ?? [], (row) => monthFormat.format(new Date(row.fields.startedAt))),
  );

  return (
    <Page
      title={t.diary}
      actions={
        <button
          type="button"
          aria-label={t.startWorkout}
          onClick={start}
          className="grid size-12 place-items-center rounded-full bg-accent text-on-accent active:scale-95"
        >
          <Plus aria-hidden className="size-6" />
        </button>
      }
    >
      <div className="md:hidden">
        <SyncIndicator />
      </div>
      {workouts?.length === 0 && (
        <Card className="mt-6 p-6 text-center">
          <p className="font-semibold">{t.noWorkouts}</p>
          <p className="text-muted">{t.noWorkoutsHint}</p>
        </Card>
      )}
      {months.map(([month, rows = []]) => (
        <section key={month}>
          <SectionTitle aside={t.workoutCount(rows.length)}>{month}</SectionTitle>
          <Card className="divide-y divide-line">
            {rows.map((row) => (
              <WorkoutItem key={row.id} row={row} />
            ))}
          </Card>
        </section>
      ))}
    </Page>
  );
}

function WorkoutItem({ row }: { row: WorkoutRow }) {
  const { t, locale } = useI18n();
  const { name, note, startedAt, endedAt } = row.fields;
  const start = new Date(startedAt);
  const duration = endedAt
    ? t.minutes(Math.max(0, Math.round((Date.parse(endedAt) - start.getTime()) / 60_000)))
    : t.inProgress;

  return (
    <Link
      to="/workouts/$workoutId"
      params={{ workoutId: row.id }}
      className="flex gap-4 p-4 active:bg-canvas"
    >
      <time
        dateTime={startedAt}
        className="grid h-14 w-14 shrink-0 content-center rounded-xl bg-canvas text-center"
      >
        <span className="text-xs text-muted">
          {start.toLocaleDateString(locale, { weekday: 'short' })}
        </span>
        <span className="text-xl leading-none font-bold">{start.getDate()}</span>
      </time>
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-2">
          <span className="truncate text-lg font-semibold">{name || t.untitled}</span>
          <span className={endedAt ? 'shrink-0 text-muted' : 'shrink-0 font-semibold text-accent'}>
            {duration}
          </span>
        </span>
        {note && <span className="line-clamp-2 text-muted">{note}</span>}
      </span>
    </Link>
  );
}
