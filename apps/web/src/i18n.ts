import { useSyncExternalStore } from 'react';

const en = {
  diary: 'Diary',
  plans: 'Plans',
  statistics: 'Statistics',
  coach: 'Coach',
  profile: 'Profile',
  comingLater: 'Coming in a later version.',
  coachLater: 'Later, your own AI agent can review your training here and suggest changes.',
  startWorkout: 'Start workout',
  noWorkouts: 'No workouts yet',
  noWorkoutsHint: 'Tap + to start your first one. It also works without a connection.',
  workoutCount: (count: number) => (count === 1 ? '1 workout' : `${count} workouts`),
  untitled: 'Workout',
  inProgress: 'In progress',
  minutes: (count: number) => `${count} min`,
  name: 'Name',
  start: 'Start',
  end: 'End',
  notes: 'Notes',
  finish: 'Finish',
  back: 'Back',
  deleteWorkout: 'Delete workout',
  workoutDeleted: 'Workout deleted',
  undo: 'Undo',
  workoutMissing: 'This workout no longer exists.',
  whoTrains: 'Who is training?',
  newProfile: 'New profile',
  create: 'Create',
  save: 'Save',
  switchProfile: 'Switch profile',
  noServer: 'The server is not reachable.',
  noServerHint:
    'Creating or adding a profile needs a connection once. After that, everything works offline.',
  hostNotAllowed: 'The server does not accept this address. Add it to FIT_TRACK_HOSTS.',
  requestFailed: 'That did not work. Please try again.',
  retry: 'Try again',
  sync: 'Sync',
  synced: 'Everything is synced',
  syncing: 'Syncing…',
  offline: 'Server not reachable',
  pending: (count: number) => (count === 1 ? '1 change waiting' : `${count} changes waiting`),
  serverError: 'The server reported an error',
  outdated: 'App and server versions do not match. Update both; your data is kept.',
  rejected: (count: number) =>
    count === 1 ? '1 change was not accepted' : `${count} changes were not accepted`,
  lastSynced: (when: string) => `Last synced ${when}`,
  neverSynced: 'Not synced yet',
  syncNow: 'Sync now',
  install: 'Install on this iPhone',
  installHint:
    'In Safari, tap Share, then “Add to Home Screen”. Do this before you start: the installed app keeps its own data.',
  updateReady: 'A new version is ready',
  reload: 'Reload',
};

type Messages = typeof en;

const de: Messages = {
  diary: 'Tagebuch',
  plans: 'Pläne',
  statistics: 'Statistik',
  coach: 'Coach',
  profile: 'Profil',
  comingLater: 'Kommt in einer späteren Version.',
  coachLater:
    'Später kann dein eigener KI-Agent hier dein Training auswerten und Vorschläge machen.',
  startWorkout: 'Training beginnen',
  noWorkouts: 'Noch keine Trainings',
  noWorkoutsHint: 'Tippe auf +, um zu beginnen. Das geht auch ohne Verbindung.',
  workoutCount: (count) => (count === 1 ? '1 Training' : `${count} Trainings`),
  untitled: 'Training',
  inProgress: 'Läuft',
  minutes: (count) => `${count} min`,
  name: 'Name',
  start: 'Startzeit',
  end: 'Endzeit',
  notes: 'Notizen',
  finish: 'Beenden',
  back: 'Zurück',
  deleteWorkout: 'Training löschen',
  workoutDeleted: 'Training gelöscht',
  undo: 'Rückgängig',
  workoutMissing: 'Dieses Training gibt es nicht mehr.',
  whoTrains: 'Wer trainiert?',
  newProfile: 'Neues Profil',
  create: 'Anlegen',
  save: 'Speichern',
  switchProfile: 'Profil wechseln',
  noServer: 'Der Server ist nicht erreichbar.',
  noServerHint:
    'Ein Profil anzulegen oder hinzuzufügen braucht einmal eine Verbindung. Danach geht alles offline.',
  hostNotAllowed: 'Der Server akzeptiert diese Adresse nicht. Ergänze sie in FIT_TRACK_HOSTS.',
  requestFailed: 'Das hat nicht geklappt. Bitte versuche es erneut.',
  retry: 'Erneut versuchen',
  sync: 'Synchronisierung',
  synced: 'Alles synchronisiert',
  syncing: 'Synchronisiere…',
  offline: 'Server nicht erreichbar',
  pending: (count) => (count === 1 ? '1 Änderung wartet' : `${count} Änderungen warten`),
  serverError: 'Der Server hat einen Fehler gemeldet',
  outdated:
    'App und Server passen nicht zusammen. Aktualisiere beide, deine Daten bleiben erhalten.',
  rejected: (count) =>
    count === 1
      ? '1 Änderung wurde nicht angenommen'
      : `${count} Änderungen wurden nicht angenommen`,
  lastSynced: (when) => `Zuletzt synchronisiert: ${when}`,
  neverSynced: 'Noch nicht synchronisiert',
  syncNow: 'Jetzt synchronisieren',
  install: 'Auf diesem iPhone installieren',
  installHint:
    'Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Mach das zuerst: Die installierte App hat ihre eigenen Daten.',
  updateReady: 'Eine neue Version ist bereit',
  reload: 'Neu laden',
};

function currentLanguage(): 'de' | 'en' {
  return navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';
}

function subscribe(listener: () => void) {
  window.addEventListener('languagechange', listener);
  return () => window.removeEventListener('languagechange', listener);
}

export function useI18n() {
  const language = useSyncExternalStore(subscribe, currentLanguage);
  return { t: language === 'de' ? de : en, language, locale: navigator.language };
}
