import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Button, Card, SectionTitle } from '../../components/ui.tsx';
import { loadEntries } from '../../data/workouts.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { WorkoutItem } from './WorkoutItem.tsx';

const PAGE_SIZE = 30;

/** Workouts grouped by month, newest first. */
export function DiaryList({ selectedId }: { selectedId?: string }) {
  const { t, locale } = useI18n();
  const { store } = useSession();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const data = useLiveQuery(async () => {
    const workouts = await store.db.workouts
      .orderBy('fields.startedAt')
      .reverse()
      .filter((row) => row.fields.deletedAt === null)
      .toArray();
    const visible = workouts.slice(0, limit).map((row) => row.id);
    return { workouts, entries: await loadEntries(store, visible) };
  }, [store, limit]);
  if (!data) return null;

  const { workouts, entries } = data;
  const monthFormat = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });
  const monthOf = (startedAt: string) => monthFormat.format(new Date(startedAt));
  const counts = Map.groupBy(workouts, (row) => monthOf(row.fields.startedAt));
  const months = Map.groupBy(workouts.slice(0, limit), (row) => monthOf(row.fields.startedAt));

  return (
    <>
      {workouts.length === 0 && (
        <Card className="mt-6 p-6 text-center">
          <p className="font-semibold">{t.noWorkouts}</p>
          <p className="text-muted">{t.noWorkoutsHint}</p>
        </Card>
      )}
      {[...months].map(([month, rows]) => (
        <section key={month}>
          <SectionTitle aside={t.workoutCount(counts.get(month)?.length ?? 0)}>
            {month}
          </SectionTitle>
          <Card className="divide-y divide-line">
            {rows.map((row) => (
              <WorkoutItem
                key={row.id}
                row={row}
                entries={entries.get(row.id) ?? []}
                selected={row.id === selectedId}
              />
            ))}
          </Card>
        </section>
      ))}
      {workouts.length > limit && (
        <Button variant="plain" className="mt-4 w-full" onClick={() => setLimit(limit + PAGE_SIZE)}>
          {t.showMore}
        </Button>
      )}
    </>
  );
}
