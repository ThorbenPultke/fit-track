import { profileSchema, type Profile } from '@fit-track/contracts';

/** Remembers the profile in use, so the app opens without a connection. */
const KEY = 'fit-track.profile';

export function loadActiveProfile(): Profile | null {
  const stored = localStorage.getItem(KEY);
  if (stored === null) return null;
  try {
    return profileSchema.parse(JSON.parse(stored));
  } catch {
    return null;
  }
}

export function storeActiveProfile(profile: Profile | null) {
  if (profile) localStorage.setItem(KEY, JSON.stringify(profile));
  else localStorage.removeItem(KEY);
}

export function isInstalled(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches;
}

export function isIPhoneBrowser(): boolean {
  return /iPhone|iPod/.test(navigator.userAgent) && !isInstalled();
}
