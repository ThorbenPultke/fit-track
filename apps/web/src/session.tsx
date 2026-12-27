import type { Profile } from '@fit-track/contracts';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { createTransport } from './data/api.ts';
import { seedCatalogue } from './data/catalogue.ts';
import { LocalStore } from './data/local-store.ts';
import { SyncController } from './data/sync-controller.ts';
import { useI18n } from './i18n.ts';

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
  const { language } = useI18n();

  const session = useMemo(() => {
    const store = new LocalStore(id);
    const sync = new SyncController(store, createTransport({ id, name }));
    store.onChange = sync.requestSync;
    return { profile: { id, name }, store, sync, setProfile };
  }, [id, name, setProfile]);

  useEffect(() => session.sync.start(), [session]);
  useEffect(() => {
    // Only after a complete sync is it certain that the profile has no exercises elsewhere.
    let done = false;
    const seedOnce = () => {
      if (done || !session.sync.getStatus().confirmed) return;
      done = true;
      void seedCatalogue(session.store, id, language);
    };
    seedOnce();
    const unsubscribe = session.sync.subscribe(seedOnce);
    return () => void unsubscribe();
  }, [session, id, language]);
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
