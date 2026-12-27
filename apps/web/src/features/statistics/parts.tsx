import {
  sumTotals,
  totalNames,
  totalsByPeriod,
  type PerformedWorkout,
  type Share,
} from '@fit-track/domain';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { BarChart, Choices, StatTile } from '../../components/charts.tsx';
import { Button, Card } from '../../components/ui.tsx';
import { useI18n } from '../../i18n.ts';
import type { Slice } from './range.ts';
import { useFormats } from './use-formats.ts';

export function BackToStatistics() {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <Button variant="plain" className="-ml-4" onClick={() => void navigate({ to: '/statistics' })}>
      <ChevronLeft aria-hidden className="inline size-5" />
      {t.statistics}
    </Button>
  );
}

export function EmptyStatistics() {
  const { t } = useI18n();
  return (
    <Card className="mt-4 p-6 text-center">
      <p className="font-semibold">{t.noStatistics}</p>
      <p className="text-muted">{t.noStatisticsHint}</p>
    </Card>
  );
}

/** Totals and their course over the weeks or months. */
export function TotalsSection({ slice, workouts }: { slice: Slice; workouts: PerformedWorkout[] }) {
  const { t, locale } = useI18n();
  const formats = useFormats();
  const [name, setName] = useState<(typeof totalNames)[number]>('workouts');
  const periods = totalsByPeriod(workouts, slice.unit, slice.from, slice.to);
  const totals = sumTotals(workouts);
  const weeks = Math.max(1, (slice.to.getTime() - slice.from.getTime()) / (7 * 86_400_000));
  const perWeek = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
    totals.workouts / weeks,
  );
  return (
    <>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label={t.totals.workouts}>
          {formats.number(totals.workouts)}
          <span className="block text-sm font-normal text-muted">{t.perWeek(perWeek)}</span>
        </StatTile>
        <StatTile label={t.totals.duration}>{formats.total('duration', totals.duration)}</StatTile>
        <StatTile label={t.totals.volume}>{formats.total('volume', totals.volume)}</StatTile>
        <StatTile label={t.totals.sets}>{formats.number(totals.sets)}</StatTile>
      </dl>
      <Card className="mt-3 p-4">
        <Choices
          label={t.chartValue}
          options={totalNames}
          names={t.totals}
          value={name}
          onChange={setName}
        />
        <div className="pt-4">
          <BarChart
            key={`${name}/${slice.from.getTime()}`}
            title={t.totals[name]}
            points={periods.map((period) => ({
              label: formats.period(period.start, slice.unit),
              value: period[name],
            }))}
            format={(value) => formats.total(name, value)}
          />
        </div>
      </Card>
    </>
  );
}

/** Rows with a bar that compares their sets. */
export function ShareList(props: {
  shares: Share[];
  nameOf: (id: string | null) => string;
  linkTo: 'exercise' | 'category';
}) {
  const { t } = useI18n();
  const most = Math.max(...props.shares.map(({ sets }) => sets), 1);
  return (
    <Card className="divide-y divide-line">
      {props.shares.map(({ id, sets, workouts }) => (
        <ShareLink key={id} id={id ?? 'none'} linkTo={props.linkTo}>
          <span className="min-w-0 flex-1">
            <span className="flex justify-between gap-3">
              <span className="truncate font-medium">{props.nameOf(id)}</span>
              <span className="shrink-0 text-sm text-muted tabular-nums">
                {t.setCount(sets)} · {t.workoutCount(workouts)}
              </span>
            </span>
            <span
              className="mt-1.5 block h-2 rounded-r bg-accent"
              style={{ width: `${(sets / most) * 100}%` }}
            />
          </span>
          <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
        </ShareLink>
      ))}
    </Card>
  );
}

function ShareLink(props: { id: string; linkTo: 'exercise' | 'category'; children: ReactNode }) {
  const className = 'flex items-center gap-3 px-4 py-3 active:bg-canvas';
  return props.linkTo === 'exercise' ? (
    <Link to="/statistics/exercises/$id" params={{ id: props.id }} className={className}>
      {props.children}
    </Link>
  ) : (
    <Link to="/statistics/categories/$id" params={{ id: props.id }} className={className}>
      {props.children}
    </Link>
  );
}
