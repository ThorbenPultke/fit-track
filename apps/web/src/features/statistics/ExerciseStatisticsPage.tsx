import {
  MAX_REPS_FOR_ONE_REP_MAX,
  bestResult,
  bestSet,
  exerciseResults,
  measuresOf,
  onlyExercises,
  type Measure,
} from '@fit-track/domain';
import { Link, getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { Choices, LineChart } from '../../components/charts.tsx';
import { Button, Card, Page, SectionTitle } from '../../components/ui.tsx';
import { useHistory } from '../../data/performed.ts';
import { formatSet } from '../../format.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { BackToStatistics, EmptyStatistics } from './parts.tsx';
import { ranges, sliceOf, useRange } from './range.ts';
import { useFormats } from './use-formats.ts';

const route = getRouteApi('/statistics/exercises/$id');
const PAGE_SIZE = 10;

export function ExerciseStatisticsPage() {
  const i18n = useI18n();
  const { t } = i18n;
  const { store } = useSession();
  const { id } = route.useParams();
  const formats = useFormats();
  const history = useHistory(store);
  const [range, setRange] = useRange();
  const [today] = useState(() => new Date());
  const [chosen, setChosen] = useState<Measure | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  if (!history) return null;

  const exercise = history.exercises.get(id);
  const workouts = onlyExercises(history.workouts, ({ exerciseId }) => exerciseId === id);
  if (!exercise || workouts.length === 0) {
    return (
      <Page title={exercise?.name ?? t.unknownExercise}>
        <BackToStatistics />
        <EmptyStatistics />
      </Page>
    );
  }

  const results = exerciseResults(workouts, id);
  const measures = measuresOf(exercise).filter((name) =>
    results.some(({ values }) => values[name] !== undefined),
  );
  const measure = measures.find((name) => name === chosen) ?? measures[0];
  const start = sliceOf(workouts, range, today).from.toISOString();
  const points = results.flatMap(({ startedAt, values }) => {
    const value = measure && values[measure];
    if (value === undefined || startedAt < start) return [];
    return [{ time: Date.parse(startedAt), label: formats.day(startedAt), value }];
  });
  const top = bestSet(workouts, id);

  return (
    <Page title={exercise.name}>
      <BackToStatistics />
      <Choices
        label={t.period}
        options={ranges}
        names={t.ranges}
        value={range}
        onChange={setRange}
      />
      {measure && (
        <Card className="mt-4 p-4">
          <Choices
            label={t.chartValue}
            options={measures}
            names={t.measures}
            value={measure}
            onChange={setChosen}
          />
          <div className="pt-4">
            {points.length > 0 ? (
              <LineChart
                key={`${measure}/${range}`}
                title={t.measures[measure]}
                points={points}
                format={(value) => formats.measure(measure, value)}
              />
            ) : (
              <p className="py-6 text-center text-muted">{t.noStatistics}</p>
            )}
          </div>
        </Card>
      )}

      <SectionTitle>{t.records}</SectionTitle>
      <Card className="divide-y divide-line">
        {top && (
          <RecordRow
            label={t.bestSet}
            value={formatSet(top.set, exercise, i18n)}
            workoutId={top.workoutId}
            day={formats.day(top.startedAt)}
          />
        )}
        {measures.map((name) => {
          const best = bestResult(results, name);
          return (
            best && (
              <RecordRow
                key={name}
                label={t.measures[name]}
                value={formats.measure(name, best.value)}
                workoutId={best.workoutId}
                day={formats.day(best.startedAt)}
              />
            )
          );
        })}
      </Card>
      {measures.includes('oneRepMax') && (
        <p className="px-4 pt-2 text-sm text-muted">{t.oneRepMaxHint(MAX_REPS_FOR_ONE_REP_MAX)}</p>
      )}

      <SectionTitle aside={t.workoutCount(workouts.length)}>{t.history}</SectionTitle>
      <Card className="divide-y divide-line">
        {workouts
          .toReversed()
          .slice(0, limit)
          .map(({ id: workoutId, startedAt, exercises }) => (
            <Link
              key={workoutId}
              to="/workouts/$workoutId"
              params={{ workoutId }}
              className="block px-4 py-3 active:bg-canvas"
            >
              <span className="block font-medium">{formats.day(startedAt)}</span>
              <span className="text-muted tabular-nums">
                {exercises
                  .flatMap(({ sets }) => sets)
                  .map((set) => formatSet(set, exercise, i18n))
                  .join(', ')}
              </span>
            </Link>
          ))}
      </Card>
      {workouts.length > limit && (
        <Button variant="plain" className="mt-4 w-full" onClick={() => setLimit(limit + PAGE_SIZE)}>
          {t.showMore}
        </Button>
      )}
    </Page>
  );
}

function RecordRow(props: { label: string; value: string; day: string; workoutId: string }) {
  return (
    <Link
      to="/workouts/$workoutId"
      params={{ workoutId: props.workoutId }}
      className="flex items-center justify-between gap-3 px-4 py-3 active:bg-canvas"
    >
      <span>
        <span className="block">{props.label}</span>
        <span className="text-sm text-muted">{props.day}</span>
      </span>
      <span className="text-right font-semibold">{props.value}</span>
    </Link>
  );
}
