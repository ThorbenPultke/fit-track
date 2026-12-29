import { shares } from '@fit-track/domain';
import { useState } from 'react';
import { Choices, LineChart } from '../../components/charts.tsx';
import { Card, Page, SectionTitle } from '../../components/ui.tsx';
import { useHistory } from '../../data/performed.ts';
import { formatWeight } from '../../format.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { EmptyStatistics, ShareList, TotalsSection } from './parts.tsx';
import { ranges, sliceOf, useRange } from './range.ts';
import { useFormats } from './use-formats.ts';

export function StatisticsPage() {
  const { t, locale } = useI18n();
  const { store } = useSession();
  const formats = useFormats();
  const history = useHistory(store);
  const [range, setRange] = useRange();
  const [today] = useState(() => new Date());
  if (!history) return <Page title={t.statistics}>{null}</Page>;

  const slice = sliceOf(history.workouts, range, today);
  const weighed = slice.workouts.flatMap(({ startedAt, bodyWeight }) =>
    bodyWeight === null
      ? []
      : [{ time: Date.parse(startedAt), label: formats.day(startedAt), value: bodyWeight }],
  );
  return (
    <Page title={t.statistics}>
      <Choices
        label={t.period}
        options={ranges}
        names={t.ranges}
        value={range}
        onChange={setRange}
      />
      {slice.workouts.length === 0 ? (
        <EmptyStatistics />
      ) : (
        <>
          <TotalsSection slice={slice} workouts={slice.workouts} />
          <SectionTitle>{t.categories}</SectionTitle>
          <ShareList
            shares={shares(slice.workouts, 'categoryId')}
            nameOf={(id) => (id && history.categories.get(id)?.name) || t.noCategory}
            linkTo="category"
          />
          <SectionTitle>{t.exercises}</SectionTitle>
          <ShareList
            shares={shares(slice.workouts, 'exerciseId')}
            nameOf={(id) => history.exercises.get(id ?? '')?.name ?? t.unknownExercise}
            linkTo="exercise"
          />
          {weighed.length > 0 && (
            <>
              <SectionTitle>{t.importFields.bodyWeight}</SectionTitle>
              <Card className="p-4">
                <LineChart
                  key={range}
                  title={t.importFields.bodyWeight}
                  points={weighed}
                  format={(grams) => formatWeight(grams, locale, 1)}
                />
              </Card>
            </>
          )}
        </>
      )}
    </Page>
  );
}
