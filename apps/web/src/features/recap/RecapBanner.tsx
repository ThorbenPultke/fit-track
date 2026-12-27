import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, PartyPopper } from 'lucide-react';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { useRecapYear } from './use-recap-year.ts';

export function RecapBanner() {
  const { t } = useI18n();
  const { store } = useSession();
  const year = useRecapYear();
  const hasWorkouts = useLiveQuery(async () => {
    if (year === null) return false;
    const [from, to] = [new Date(year, 0, 1), new Date(year + 1, 0, 1)];
    const found = await store.db.workouts
      .where('fields.startedAt')
      .between(from.toISOString(), to.toISOString())
      .filter(({ fields }) => fields.deletedAt === null && fields.endedAt !== null)
      .first();
    return found !== undefined;
  }, [store, year]);
  if (year === null || !hasWorkouts) return null;
  return (
    <Link
      to="/recap"
      className="mt-4 flex min-h-20 items-center gap-4 rounded-3xl bg-accent px-5 py-3 text-on-accent"
    >
      <PartyPopper aria-hidden className="size-8 shrink-0" />
      <span className="flex-1">
        <span className="block text-lg font-bold">{t.recapTitle(year)}</span>
        <span className="block">{t.recapHint}</span>
      </span>
      <ChevronRight aria-hidden className="size-6 shrink-0" />
    </Link>
  );
}
