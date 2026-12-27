import { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Snackbar } from './components/toast.tsx';
import { useI18n } from './i18n.ts';

/** Offers a new app version instead of reloading in the middle of a workout. */
export function UpdatePrompt() {
  const { t } = useI18n();
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const {
    needRefresh: [updateReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, registered) => {
      registration.current = registered;
    },
  });

  useEffect(() => {
    // An installed app may stay open for weeks, so also look whenever it is opened.
    const check = () => {
      if (document.visibilityState === 'visible')
        registration.current?.update().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  if (!updateReady) return null;
  return (
    <Snackbar
      message={t.updateReady}
      label={t.reload}
      onAction={() => void updateServiceWorker(true)}
    />
  );
}
