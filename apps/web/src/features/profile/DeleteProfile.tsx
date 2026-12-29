import { useLiveQuery } from 'dexie-react-hooks';
import { useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { Sheet } from '../../components/Sheet.tsx';
import { Button } from '../../components/ui.tsx';
import { ApiError, deleteProfile } from '../../data/api.ts';
import { restTimer } from '../../data/rest-timer.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';

/** True after the profile was deleted on another device. Its data here can only be removed. */
export function useProfileDeleted(): boolean {
  const { sync } = useSession();
  return useSyncExternalStore(sync.subscribe, sync.getStatus).problem === 'profile_deleted';
}

export function DeleteProfile() {
  const { t } = useI18n();
  const deleted = useProfileDeleted();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" className="w-full text-left" onClick={() => setOpen(true)}>
        {deleted ? t.removeProfile : t.deleteProfile}
      </Button>
      {open && <ConfirmSheet deleted={deleted} onClose={() => setOpen(false)} />}
    </>
  );
}

function ConfirmSheet({ deleted, onClose }: { deleted: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { profile, store, setProfile } = useSession();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const workouts = useLiveQuery(
    () => store.db.workouts.filter(({ fields }) => fields.deletedAt === null).count(),
    [store],
    0,
  );

  async function confirm() {
    setWorking(true);
    try {
      if (!deleted) await deleteProfile(profile.id);
    } catch (cause) {
      const offline = cause instanceof ApiError && cause.problem === 'offline';
      setError(offline ? t.noServer : t.requestFailed);
      setWorking(false);
      return;
    }
    restTimer.stop();
    // Nothing may use the database any more when it is deleted.
    flushSync(() => setProfile(null));
    await store.db.delete().catch(console.error);
  }

  return (
    <Sheet
      title={deleted ? t.removeProfile : t.deleteProfileTitle(profile.name)}
      onClose={onClose}
      footer={
        <Button
          variant="danger"
          className="min-h-14 w-full bg-surface text-lg"
          disabled={working}
          onClick={() => void confirm()}
        >
          {deleted ? t.removeProfile : t.deleteProfileNow}
        </Button>
      }
    >
      <p>{deleted ? t.removeProfileHint : t.deleteProfileHint(workouts)}</p>
      {error && (
        <p role="alert" className="pt-3 text-danger">
          {error}
        </p>
      )}
    </Sheet>
  );
}
