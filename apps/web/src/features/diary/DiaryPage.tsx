import { Link, useNavigate } from '@tanstack/react-router';
import { CalendarDays, Plus } from 'lucide-react';
import { SyncIndicator } from '../../components/SyncIndicator.tsx';
import { Page } from '../../components/ui.tsx';
import { startWorkout } from '../../data/workouts.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { DiaryList } from './DiaryList.tsx';

export function DiaryPage() {
  const { t } = useI18n();
  const { store } = useSession();
  const navigate = useNavigate();

  async function start() {
    const workoutId = await startWorkout(store);
    await navigate({ to: '/workouts/$workoutId', params: { workoutId } });
  }

  return (
    <Page
      title={t.diary}
      actions={
        <div className="flex gap-2">
          <Link
            to="/calendar"
            aria-label={t.calendar}
            className="grid size-12 place-items-center rounded-full bg-surface"
          >
            <CalendarDays aria-hidden className="size-6" />
          </Link>
          <button
            type="button"
            aria-label={t.startWorkout}
            onClick={() => void start()}
            className="grid size-12 place-items-center rounded-full bg-accent text-on-accent active:scale-95"
          >
            <Plus aria-hidden className="size-6" />
          </button>
        </div>
      }
    >
      <div className="md:hidden">
        <SyncIndicator />
      </div>
      <DiaryList />
    </Page>
  );
}
