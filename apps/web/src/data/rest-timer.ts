export const DEFAULT_REST_SECONDS = 90;

export interface Rest {
  workoutId: string;
  /** Milliseconds since 1970, so the timer stays right after a reload or while suspended. */
  endsAt: number;
}

const KEY = 'fit-track-rest';
/** How long "rest is over" stays visible. */
const LINGER_MS = 30_000;

let rest = load();
let alarm: ReturnType<typeof setTimeout> | undefined;
let audio: AudioContext | undefined;
const listeners = new Set<() => void>();

function load(): Rest | null {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Rest | null;
    return stored && stored.endsAt > Date.now() ? stored : null;
  } catch {
    return null;
  }
}

function set(next: Rest | null) {
  rest = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  schedule();
  for (const listener of listeners) listener();
}

function schedule() {
  clearTimeout(alarm);
  if (!rest) return;
  const { endsAt } = rest;
  alarm = setTimeout(() => {
    // A suspended app wakes up late. An old alarm would only be confusing.
    if (Date.now() - endsAt < 3_000) signal();
    alarm = setTimeout(() => set(null), Math.max(0, endsAt + LINGER_MS - Date.now()));
  }, endsAt - Date.now());
}

function signal() {
  navigator.vibrate?.([200, 100, 200]);
  if (audio?.state !== 'running') return;
  for (const [delay, pitch] of [
    [0, 660],
    [0.2, 880],
  ] as const) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.2, audio.currentTime + delay);
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + delay + 0.18);
    tone.connect(volume).connect(audio.destination);
    tone.start(audio.currentTime + delay);
    tone.stop(audio.currentTime + delay + 0.2);
  }
}

/** Must run inside a tap, because browsers only allow sound after one. */
function unlockAudio() {
  // Plays along with music instead of stopping it.
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'ambient';
  if (typeof AudioContext === 'undefined') return;
  audio ??= new AudioContext();
  void audio.resume();
}

schedule();

export const restTimer = {
  get: () => rest,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  start(workoutId: string, seconds: number) {
    unlockAudio();
    set(seconds > 0 ? { workoutId, endsAt: Date.now() + seconds * 1000 } : null);
  },
  adjust(seconds: number) {
    if (!rest) return;
    const endsAt = Math.max(rest.endsAt, Date.now()) + seconds * 1000;
    set(endsAt > Date.now() ? { ...rest, endsAt } : null);
  },
  stop: () => set(null),
};
