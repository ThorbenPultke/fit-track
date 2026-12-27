import type { Profile } from '@fit-track/contracts';
import { RouterProvider } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { ToastProvider } from './components/toast.tsx';
import { loadActiveProfile, storeActiveProfile } from './data/device.ts';
import { ProfileChoice } from './features/profile/ProfileChoice.tsx';
import { useI18n } from './i18n.ts';
import { router } from './router.tsx';
import { SessionProvider } from './session.tsx';

export function App() {
  const { language } = useI18n();
  const [profile, setProfile] = useState(loadActiveProfile);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const choose = useCallback((next: Profile | null) => {
    storeActiveProfile(next);
    setProfile(next);
  }, []);

  if (!profile) return <ProfileChoice onChoose={choose} />;
  return (
    <SessionProvider key={profile.id} profile={profile} setProfile={choose}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </SessionProvider>
  );
}
