import { useSyncExternalStore } from 'react';

/** Settings of this device. They are about the look, so they are not synced. */
export interface Settings {
  showCoach: boolean;
  /** Shows hints from the rules of the Coach. */
  showHints: boolean;
  /** Shows the yearly recap outside of December, too. */
  previewRecap: boolean;
}

const STORAGE_KEY = 'fit-track-settings';
const defaults: Settings = { showCoach: true, showHints: true, previewRecap: false };
const listeners = new Set<() => void>();

function read(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Settings>;
    return { ...defaults, ...stored };
  } catch {
    return defaults;
  }
}

let current = read();

export function changeSettings(change: Partial<Settings>) {
  current = { ...current, ...change };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  for (const listener of listeners) listener();
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
