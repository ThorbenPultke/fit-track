import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { AppShell } from './components/AppShell.tsx';
import { ComingLater } from './features/ComingLater.tsx';
import { CalendarPage } from './features/diary/CalendarPage.tsx';
import { DiaryPage } from './features/diary/DiaryPage.tsx';
import { ExercisesPage } from './features/exercises/ExercisesPage.tsx';
import { ImportPage } from './features/import/ImportPage.tsx';
import { PlanPage } from './features/plans/PlanPage.tsx';
import { PlansPage } from './features/plans/PlansPage.tsx';
import { ProfilePage } from './features/profile/ProfilePage.tsx';
import { CategoryStatisticsPage } from './features/statistics/CategoryStatisticsPage.tsx';
import { ExerciseStatisticsPage } from './features/statistics/ExerciseStatisticsPage.tsx';
import { StatisticsPage } from './features/statistics/StatisticsPage.tsx';
import { RecapPage } from './features/recap/RecapPage.tsx';
import { WorkoutPage } from './features/workout/WorkoutPage.tsx';
import { useI18n } from './i18n.ts';

const root = createRootRoute({ component: AppShell });
const parent = { getParentRoute: () => root };

const routeTree = root.addChildren([
  createRoute({ ...parent, path: '/', component: DiaryPage }),
  createRoute({ ...parent, path: '/calendar', component: CalendarPage }),
  createRoute({ ...parent, path: '/exercises', component: ExercisesPage }),
  createRoute({ ...parent, path: '/workouts/$workoutId', component: WorkoutPage }),
  createRoute({ ...parent, path: '/plans', component: PlansPage }),
  createRoute({ ...parent, path: '/import', component: ImportPage }),
  createRoute({ ...parent, path: '/plans/$planId', component: PlanPage }),
  createRoute({ ...parent, path: '/statistics', component: StatisticsPage }),
  createRoute({ ...parent, path: '/statistics/exercises/$id', component: ExerciseStatisticsPage }),
  createRoute({ ...parent, path: '/statistics/categories/$id', component: CategoryStatisticsPage }),
  createRoute({ ...parent, path: '/recap', component: RecapPage }),
  createRoute({ ...parent, path: '/coach', component: CoachPage }),
  createRoute({ ...parent, path: '/profile', component: ProfilePage }),
]);

export const router = createRouter({ routeTree, scrollRestoration: true });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

function CoachPage() {
  const { t } = useI18n();
  return <ComingLater title={t.coach} text={t.coachLater} />;
}
