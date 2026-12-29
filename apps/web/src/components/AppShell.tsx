import { Link, Outlet } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3, ClipboardList, NotebookText, Sparkles, UserRound } from 'lucide-react';
import { WorkoutBar } from '../features/workout/WorkoutBar.tsx';
import { useSettings } from '../data/settings.ts';
import { useI18n } from '../i18n.ts';
import { useSession } from '../session.tsx';
import { SyncIndicator } from './SyncIndicator.tsx';

const tabs = [
  { to: '/', label: 'diary', Icon: NotebookText },
  { to: '/plans', label: 'plans', Icon: ClipboardList },
  { to: '/statistics', label: 'statistics', Icon: BarChart3 },
  { to: '/coach', label: 'coach', Icon: Sparkles },
  { to: '/profile', label: 'profile', Icon: UserRound },
] as const;

export function AppShell() {
  const { t } = useI18n();
  const { showCoach } = useSettings();
  const { store } = useSession();
  const pending = useLiveQuery(
    () =>
      store.db.suggestions
        .where('fields.status')
        .equals('pending')
        .filter(({ fields }) => fields.deletedAt === null)
        .count(),
    [store],
    0,
  );
  const visible = tabs.filter(({ to }) => to !== '/coach' || showCoach);
  return (
    <div className="min-h-dvh md:pl-56">
      <main className="pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
        <Outlet />
        <WorkoutBar />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:inset-y-0 md:right-auto md:w-56 md:border-t-0 md:border-r md:p-3">
        <p className="hidden px-3 pt-4 pb-6 text-xl font-bold md:block">Fit-Track</p>
        <ul className="flex md:flex-col md:gap-1">
          {visible.map(({ to, label, Icon }) => (
            <li key={to} className="min-w-0 flex-1 md:flex-none">
              <Link
                to={to}
                activeOptions={{ exact: true }}
                className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted aria-[current=page]:text-accent md:min-h-11 md:flex-row md:justify-start md:gap-3 md:rounded-xl md:px-3 md:text-base md:aria-[current=page]:bg-canvas"
              >
                <span className="relative">
                  <Icon aria-hidden className="size-6 md:size-5" />
                  {to === '/coach' && pending > 0 && (
                    <span
                      aria-label={t.pendingSuggestions(pending)}
                      className="absolute -top-1.5 -right-2.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-accent px-1 text-xs font-bold text-on-accent"
                    >
                      {pending}
                    </span>
                  )}
                </span>
                {t[label]}
              </Link>
            </li>
          ))}
        </ul>
        <div className="absolute inset-x-6 bottom-6 hidden md:block">
          <SyncIndicator />
        </div>
      </nav>
    </div>
  );
}
