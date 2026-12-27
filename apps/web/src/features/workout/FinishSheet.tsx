import { useState } from 'react';
import { Sheet } from '../../components/Sheet.tsx';
import { Button, Card } from '../../components/ui.tsx';
import { summaryOf, suggestedEnd, type Entry, type WorkoutRow } from '../../data/workouts.ts';
import { formatWeight } from '../../format.ts';
import { useI18n } from '../../i18n.ts';

export function FinishSheet(props: {
  workout: WorkoutRow;
  entries: Entry[];
  onFinish: (choice: { endedAt: string; confirmOpen: boolean }) => void;
  onClose: () => void;
}) {
  const { workout, entries, onFinish, onClose } = props;
  const { t, locale } = useI18n();
  const [endedAt] = useState(() => suggestedEnd(workout.fields, entries));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { exercises, sets, open, volume } = summaryOf(entries, workout.fields.bodyWeight);
  const minutes = Math.round((Date.parse(endedAt) - Date.parse(workout.fields.startedAt)) / 60_000);
  const time = (instant: string) =>
    new Date(instant).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

  const facts = [
    [t.duration, t.minutes(Math.max(0, minutes))],
    [t.exercises, exercises],
    [t.sets, sets],
    [t.volume, formatWeight(volume, locale, 0)],
  ];

  return (
    <Sheet
      title={t.finishTitle}
      onClose={onClose}
      footer={
        <Button
          className="min-h-14 w-full text-lg"
          onClick={() => onFinish({ endedAt, confirmOpen })}
        >
          {t.finishNow}
        </Button>
      }
    >
      <dl className="grid grid-cols-2 gap-3">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse rounded-2xl bg-surface p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="pt-2 text-center text-sm text-muted">
        {time(workout.fields.startedAt)} – {time(endedAt)}
      </p>
      {open > 0 && (
        <Card className="mt-3 p-4">
          <p className="font-semibold">{t.openSets(open)}</p>
          {[false, true].map((value) => (
            <label key={String(value)} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name="open-sets"
                className="size-5 accent-accent"
                checked={confirmOpen === value}
                onChange={() => setConfirmOpen(value)}
              />
              {value ? t.openSetsConfirm : t.openSetsRemove}
            </label>
          ))}
        </Card>
      )}
    </Sheet>
  );
}
