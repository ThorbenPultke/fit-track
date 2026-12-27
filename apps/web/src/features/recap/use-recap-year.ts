import { recapYear } from '@fit-track/domain';
import { useEffect, useState } from 'react';
import { useSettings } from '../../data/settings.ts';

const CHECK_MS = 60_000;

/** The year to look back on, or null outside of the time around New Year. */
export function useRecapYear(): number | null {
  const { previewRecap } = useSettings();
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    // The app may stay open for days.
    const update = () => setToday(new Date());
    const timer = setInterval(update, CHECK_MS);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return recapYear(today) ?? (previewRecap ? today.getFullYear() : null);
}
