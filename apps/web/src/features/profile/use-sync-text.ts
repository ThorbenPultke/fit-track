import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';

export function useSyncText(): { text: string; tone: 'good' | 'waiting' | 'bad' } {
  const { t } = useI18n();
  const { store, sync } = useSession();
  const { problem, confirmed } = useSyncExternalStore(sync.subscribe, sync.getStatus);
  const pending = useLiveQuery(() => store.db.outbox.count(), [store]);
  const rejected = useLiveQuery(() => store.db.rejected.count(), [store], 0);
  const waiting = pending ? ` · ${t.pending(pending)}` : '';

  if (problem === 'outdated') return { text: t.outdated, tone: 'bad' };
  if (problem === 'host_not_allowed') return { text: t.hostNotAllowed, tone: 'bad' };
  if (problem === 'profile_deleted') return { text: t.profileDeleted, tone: 'bad' };
  if (problem === 'server_error') return { text: t.serverError + waiting, tone: 'bad' };
  if (problem === 'offline') return { text: t.offline + waiting, tone: 'waiting' };
  // Until both are known, something may still be missing on either side.
  if (!confirmed || pending !== 0) return { text: t.syncing, tone: 'waiting' };
  if (rejected > 0) return { text: t.rejected(rejected), tone: 'bad' };
  return { text: t.synced, tone: 'good' };
}
