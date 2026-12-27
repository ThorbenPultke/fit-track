import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, NotebookText } from 'lucide-react';
import { useState } from 'react';
import { Card, Page, SectionTitle } from '../../components/ui.tsx';
import { loadEntries } from '../../data/workouts.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { dayKey, monthGrid } from './month.ts';
import { WorkoutItem } from './WorkoutItem.tsx';

export function CalendarPage() {
  const { t, locale } = useI18n();
  const { store } = useSession();
  const [today] = useState(() => new Date());
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(() => dayKey(today));
  const data = useLiveQuery(async () => {
    const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    const workouts = await store.db.workouts
      .where('fields.startedAt')
      .between(month.toISOString(), next.toISOString())
      .filter((row) => row.fields.deletedAt === null)
      .toArray();
    return {
      workouts,
      entries: await loadEntries(
        store,
        workouts.map((row) => row.id),
      ),
    };
  }, [store, month]);

  const days = Map.groupBy(data?.workouts ?? [], (row) => dayKey(new Date(row.fields.startedAt)));
  const grid = monthGrid(month.getFullYear(), month.getMonth());
  const shown = days.get(selected) ?? [];
  // 5 January 2026 is a Monday.
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 0, 5 + index).toLocaleDateString(locale, { weekday: 'short' }),
  );

  function move(offset: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + offset, 1);
    setMonth(next);
    setSelected(dayKey(dayKey(next).slice(0, 7) === dayKey(today).slice(0, 7) ? today : next));
  }

  return (
    <Page
      title={t.calendar}
      actions={
        <Link
          to="/"
          aria-label={t.diary}
          className="grid size-12 place-items-center rounded-full bg-surface"
        >
          <NotebookText aria-hidden className="size-6" />
        </Link>
      }
    >
      <Card className="p-3">
        <div className="flex items-center justify-between">
          <ArrowButton label={t.previousMonth} onClick={() => move(-1)}>
            <ChevronLeft aria-hidden className="size-6" />
          </ArrowButton>
          <h2 aria-live="polite" className="font-semibold">
            {month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
          </h2>
          <ArrowButton label={t.nextMonth} onClick={() => move(1)}>
            <ChevronRight aria-hidden className="size-6" />
          </ArrowButton>
        </div>
        <div className="grid grid-cols-7 text-center">
          {weekdays.map((weekday) => (
            <span key={weekday} aria-hidden className="py-2 text-xs text-muted">
              {weekday}
            </span>
          ))}
          {grid.map((date, index) => {
            if (!date) return <span key={index} />;
            const key = dayKey(date);
            const count = days.get(key)?.length ?? 0;
            const label = date.toLocaleDateString(locale, { day: 'numeric', month: 'long' });
            return (
              <button
                key={index}
                type="button"
                aria-label={count > 0 ? `${label}, ${t.workoutCount(count)}` : label}
                aria-pressed={key === selected}
                aria-current={key === dayKey(today) ? 'date' : undefined}
                onClick={() => setSelected(key)}
                className={`mx-auto grid size-11 place-items-center rounded-full tabular-nums aria-pressed:outline-2 aria-pressed:outline-accent ${count > 0 ? 'bg-accent font-bold text-on-accent aria-pressed:outline-offset-2' : 'aria-[current=date]:font-bold aria-[current=date]:text-accent'}`}
              >
                {date.getDate()}
              </button>
            );
          })}
        </div>
      </Card>
      <SectionTitle>
        {new Date(`${selected}T00:00`).toLocaleDateString(locale, { dateStyle: 'full' })}
      </SectionTitle>
      <Card className="divide-y divide-line">
        {shown.map((row) => (
          <WorkoutItem key={row.id} row={row} entries={data?.entries.get(row.id) ?? []} />
        ))}
        {data && shown.length === 0 && (
          <p className="p-4 text-center text-muted">{t.noWorkoutsOnDay}</p>
        )}
      </Card>
    </Page>
  );
}

function ArrowButton(props: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      onClick={props.onClick}
      className="grid size-11 place-items-center text-accent"
    >
      {props.children}
    </button>
  );
}
