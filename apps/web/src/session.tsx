import type { Profile } from '@fit-track/contracts';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { createTransport } from './data/api.ts';
import { LocalStore } from './data/local-store.ts';
import { SyncController } from './data/sync-controller.ts';

export interface Session {
  profile: Profile;
  store: LocalStore;
  sync: SyncController;
  /** Opens another profile, stores a new name, or returns to the profile choice with null. */
  setProfile: (profile: Profile | null) => void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider(props: {
  profile: Profile;
  setProfile: Session['setProfile'];
  children: ReactNode;
}) {
  const { profile, setProfile, children } = props;
  const { id, name } = profile;

  const session = useMemo(() => {
    const store = new LocalStore(id);
    const sync = new SyncController(store, createTransport({ id, name }));
    store.onChange = sync.requestSync;
    return { profile: { id, name }, store, sync, setProfile };
  }, [id, name, setProfile]);

  useEffect(() => session.sync.start(), [session]);
  useEffect(() => {
    // Asks the browser not to clear the training data when space runs low.
    void navigator.storage?.persist?.();
  }, []);

  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs a SessionProvider');
  return session;
}
