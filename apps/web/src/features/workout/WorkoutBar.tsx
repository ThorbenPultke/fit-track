import { formatClock } from '@fit-track/domain';
import { Link, useRouterState } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, X } from 'lucide-react';
import { useSyncExternalStore, type ReactNode } from 'react';
import { useSeconds, useWakeLock } from '../../components/hooks.ts';
import { restTimer, type Rest } from '../../data/rest-timer.ts';
import type { WorkoutRow } from '../../data/workouts.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';

/** Shows the rest timer, and leads back to the running workout from every other screen. */
export function WorkoutBar() {
  const { store } = useSession();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const rest = useSyncExternalStore(restTimer.subscribe, restTimer.get);
  const running = useLiveQuery(
    () =>
      store.db.workouts
        .orderBy('fields.startedAt')
        .reverse()
        .filter((row) => row.fields.deletedAt === null && row.fields.endedAt === null)
        .first(),
    [store],
  );
  useWakeLock(rest !== null);

  const workoutPath = running && `/workouts/${running.id}`;
  const showWorkout = running && path !== workoutPath;
  if (!rest && !showWorkout) return null;
  return (
    <>
      <div aria-hidden className="h-20" />
      <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 mx-auto flex max-w-xl flex-col overflow-hidden rounded-2xl bg-surface shadow-lg ring-1 ring-line md:right-3 md:bottom-4 md:left-59">
        {rest && <RestBar rest={rest} />}
        {showWorkout && <RunningLink workout={running} />}
      </div>
    </>
  );
}

function RestBar({ rest }: { rest: Rest }) {
  const { t } = useI18n();
  const left = Math.ceil(rest.endsAt / 1000) - useSeconds();
  const over = left <= 0;
  return (
    <div
      className={`flex min-h-14 items-center justify-between pl-4 ${over ? 'bg-accent text-on-accent' : ''}`}
    >
      <span role="timer" className="flex items-baseline gap-2 font-semibold">
        {over ? t.restOver : t.rest}
        {!over && <span className="text-2xl font-bold tabular-nums">{formatClock(left)}</span>}
      </span>
      <span className="flex">
        {!over && (
          <>
            <BarButton label={t.shorterRest} onClick={() => restTimer.adjust(-15)}>
              −15
            </BarButton>
            <BarButton label={t.longerRest} onClick={() => restTimer.adjust(15)}>
              +15
            </BarButton>
          </>
        )}
        <BarButton label={over ? t.close : t.skipRest} onClick={restTimer.stop}>
          <X aria-hidden className="size-5" />
        </BarButton>
      </span>
    </div>
  );
}

function BarButton(props: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      onClick={props.onClick}
      className="grid size-13 place-items-center font-semibold tabular-nums"
    >
      {props.children}
    </button>
  );
}

function RunningLink({ workout }: { workout: WorkoutRow }) {
  const { t } = useI18n();
  const seconds = useSeconds() - Math.floor(Date.parse(workout.fields.startedAt) / 1000);
  return (
    <Link
      to="/workouts/$workoutId"
      params={{ workoutId: workout.id }}
      aria-label={t.running}
      className="flex min-h-14 items-center gap-3 px-4 font-semibold"
    >
      <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-accent" />
      <span className="min-w-0 flex-1 truncate">{workout.fields.name || t.untitled}</span>
      <span className="text-muted tabular-nums">{formatClock(Math.max(0, seconds))}</span>
      <ChevronRight aria-hidden className="size-5 text-muted" />
    </Link>
  );
}
