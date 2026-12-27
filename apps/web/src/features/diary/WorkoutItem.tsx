import { Link } from '@tanstack/react-router';
import { summaryOf, type Entry, type WorkoutRow } from '../../data/workouts.ts';
import { formatWeight } from '../../format.ts';
import { useI18n } from '../../i18n.ts';

const VISIBLE_EXERCISES = 3;

export function WorkoutItem(props: { row: WorkoutRow; entries: Entry[]; selected?: boolean }) {
  const { row, entries, selected = false } = props;
  const { t, locale } = useI18n();
  const { name, note, startedAt, endedAt, bodyWeight } = row.fields;
  const start = new Date(startedAt);
  const { sets, volume } = summaryOf(entries, bodyWeight);
  const minutes = endedAt && Math.round((Date.parse(endedAt) - start.getTime()) / 60_000);
  const facts = [
    sets > 0 && t.setCount(sets),
    volume > 0 && formatWeight(volume, locale, 0),
  ].filter(Boolean);
  const hidden = entries.length - VISIBLE_EXERCISES;

  return (
    <Link
      to="/workouts/$workoutId"
      params={{ workoutId: row.id }}
      className={`flex gap-4 p-4 active:bg-canvas ${selected ? 'bg-accent/10' : ''}`}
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
            {minutes === null ? t.inProgress : t.minutes(Math.max(0, Number(minutes)))}
          </span>
        </span>
        {facts.length > 0 && <span className="block text-sm text-muted">{facts.join(' · ')}</span>}
        {entries.slice(0, VISIBLE_EXERCISES).map((entry) => {
          const done = entry.sets.filter((set) => set.fields.completedAt !== null).length;
          return (
            <span key={entry.row.id} className="block truncate">
              <span className="text-muted tabular-nums">{done} × </span>
              {entry.exercise?.fields.name ?? t.unknownExercise}
            </span>
          );
        })}
        {hidden > 0 && <span className="block text-sm text-muted">{t.moreExercises(hidden)}</span>}
        {note && <span className="line-clamp-2 text-sm text-muted">{note}</span>}
      </span>
    </Link>
  );
}
