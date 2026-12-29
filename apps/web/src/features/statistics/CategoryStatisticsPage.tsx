import { onlyExercises, shares } from '@fit-track/domain';
import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { Choices } from '../../components/charts.tsx';
import { Page, SectionTitle } from '../../components/ui.tsx';
import { useHistory } from '../../data/performed.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { BackToStatistics, EmptyStatistics, ShareList, TotalsSection } from './parts.tsx';
import { ranges, sliceOf, useRange } from './range.ts';

const route = getRouteApi('/statistics/categories/$id');

export function CategoryStatisticsPage() {
  const { t } = useI18n();
  const { store } = useSession();
  const { id } = route.useParams();
  const history = useHistory(store);
  const [range, setRange] = useRange();
  const [today] = useState(() => new Date());
  if (!history) return null;

  const all = onlyExercises(history.workouts, ({ categoryId }) => (categoryId ?? 'none') === id);
  const slice = sliceOf(all, range, today);
  return (
    <Page title={history.categories.get(id)?.name ?? t.noCategory}>
      <BackToStatistics />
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
          <p className="px-4 pt-2 text-sm text-muted">{t.categoryDurationHint}</p>
          <SectionTitle>{t.exercises}</SectionTitle>
          <ShareList
            shares={shares(slice.workouts, 'exerciseId')}
            nameOf={(exercise) => history.exercises.get(exercise ?? '')?.name ?? t.unknownExercise}
            linkTo="exercise"
          />
        </>
      )}
    </Page>
  );
}
