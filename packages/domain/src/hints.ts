import type { CategoryFields, ExerciseFields } from '@fit-track/contracts';
import type { TrainingHistory } from './history.ts';
import { oneRepMax } from './records.ts';
import type { PerformedExercise, PerformedSet, PerformedWorkout } from './statistics.ts';
import { setLoad } from './volume.ts';

/** The rules, their sources and which numbers are only a choice are described in docs/coach.md. */

const DAY_MS = 86_400_000;
const MIN_SESSIONS = 4;
/** An exercise that was not done for longer is no longer current. */
const CURRENT_DAYS = 42;
export const BREAK_DAYS = 21;
const LONG_BREAK_DAYS = 56;
/** Estimates are more accurate with fewer repetitions. */
const MAX_REPS_FOR_HINTS = 10;
const DEFAULT_STEP = 2500;
/** Smaller differences come from converting pounds, not from the equipment. */
const SMALLEST_STEP = 500;
/** Sets per week that are enough for a good stimulus for growth. */
export const WEEKLY_SETS_GOAL = 10;
const VOLUME_WEEKS = 4;

export type PlateauAdvice = 'second_day' | 'more_sets' | 'rep_range';

/** Weights in grams, exactly as they are entered: extra weight or support where that applies. */
export type ExerciseHint = { exerciseId: string } & (
  | { kind: 'reps'; weight: number | null; reps: number; nextReps: number }
  | { kind: 'weight'; weight: number; reps: number; nextWeight: number }
  | { kind: 'plateau'; best: number; previousBest: number; advice: PlateauAdvice }
  | { kind: 'record'; weight: number; reps: number; best: number }
);

export type GeneralHint =
  | { kind: 'break'; days: number; percent: 10 | 20 }
  | { kind: 'fatigue'; exerciseIds: string[] }
  | { kind: 'focus'; categoryId: string; setsPerWeek: number };

export type Hint = ExerciseHint | GeneralHint;

export interface WeeklySets {
  /** Null for exercises without a category. */
  categoryId: string | null;
  setsPerWeek: number;
  /** Average number of days per week with at least one set. */
  daysPerWeek: number;
}

export interface Insights {
  hints: Hint[];
  /** Average of the last 4 weeks, one entry per category in use, most sets first. */
  weeklySets: WeeklySets[];
}

/** The sets with the highest load of one session. Warm-ups do not count. */
interface Session {
  time: number;
  /** Null if the exercise does not record a weight. */
  weight: number | null;
  /** The fewest repetitions in any of the sets with that weight. */
  reps: number;
  /** Load including the body weight. Null if that is unknown. */
  load: number | null;
  oneRepMax: number | null;
  sets: number;
  target: string | null;
}

export function findInsights(history: TrainingHistory, now: Date): Insights {
  const past = history.workouts.filter(({ startedAt }) => Date.parse(startedAt) <= now.getTime());
  const weeklySets = setsPerWeek(past, history.categories, now);
  return { hints: findHints(past, history, weeklySets, now), weeklySets };
}

function findHints(
  workouts: PerformedWorkout[],
  { exercises, categories }: TrainingHistory,
  weeklySets: WeeklySets[],
  now: Date,
): Hint[] {
  const lastWorkout = workouts.at(-1);
  if (!lastWorkout) return [];
  const daysAgo = (time: number) => (now.getTime() - time) / DAY_MS;

  const pause = daysAgo(Date.parse(lastWorkout.startedAt));
  if (pause >= BREAK_DAYS) {
    const percent = pause >= LONG_BREAK_DAYS ? 20 : 10;
    return [{ kind: 'break', days: Math.floor(pause), percent }];
  }

  const focus = weeklySets.flatMap(({ categoryId, setsPerWeek: sets }): Hint[] =>
    categoryId && categories.get(categoryId)?.focus && sets < WEEKLY_SETS_GOAL
      ? [{ kind: 'focus', categoryId, setsPerWeek: sets }]
      : [],
  );

  const sessions = sessionsByExercise(workouts, exercises);
  // Lighter weights right after a break say nothing about fatigue or a plateau.
  const steadyDays = daysSinceBreak(workouts, now);
  const tired = steadyDays >= 63 ? findFatigue(sessions, now) : [];
  if (tired.length > 0) return [{ kind: 'fatigue', exerciseIds: tired }, ...focus];

  const hints: ExerciseHint[] = [];
  for (const [exerciseId, list] of sessions) {
    const exercise = exercises.get(exerciseId);
    const latest = list.at(-1);
    if (!exercise || exercise.hintsOff || !latest) continue;
    if (list.length < MIN_SESSIONS || daysAgo(latest.time) > CURRENT_DAYS) continue;
    const hint =
      findProgress(exerciseId, list, exercise) ??
      (steadyDays >= 126 ? findPlateau(exerciseId, list, now) : null) ??
      findRecord(exerciseId, list, exercise);
    if (hint) hints.push(hint);
  }
  const order = { weight: 0, reps: 1, plateau: 2, record: 3 };
  return [...hints.sort((a, b) => order[a.kind] - order[b.kind]), ...focus];
}

function daysSinceBreak(workouts: PerformedWorkout[], now: Date): number {
  const times = workouts.map(({ startedAt }) => Date.parse(startedAt));
  for (let index = times.length - 1; index > 0; index--) {
    const [time = 0, previous = 0] = [times[index], times[index - 1]];
    if (time - previous >= BREAK_DAYS * DAY_MS) return (now.getTime() - time) / DAY_MS;
  }
  return Infinity;
}

function sessionsByExercise(
  workouts: PerformedWorkout[],
  exercises: TrainingHistory['exercises'],
): Map<string, Session[]> {
  const found = new Map<string, Session[]>();
  for (const { startedAt, bodyWeight, exercises: performed } of workouts) {
    // The same exercise can appear twice in one workout.
    for (const [id, parts] of Map.groupBy(performed, ({ exerciseId }) => exerciseId)) {
      const exercise = exercises.get(id);
      if (!exercise || exercise.deletedAt !== null || !exercise.metrics.includes('reps')) continue;
      const session = toSession(Date.parse(startedAt), parts, exercise, bodyWeight);
      if (session) found.set(id, [...(found.get(id) ?? []), session]);
    }
  }
  return found;
}

function toSession(
  time: number,
  parts: PerformedExercise[],
  { metrics, loadMode }: ExerciseFields,
  bodyWeight: number | null,
): Session | null {
  const hasWeight = metrics.includes('weight');
  const sets = parts
    .flatMap((part) => part.sets)
    .filter(({ kind, reps }) => kind !== 'warmup' && reps !== null && reps > 0)
    // Weight that nobody entered is unknown, except on top of the body weight.
    .filter(({ weight }) => !hasWeight || weight !== null || loadMode !== 'external');
  if (sets.length === 0) return null;
  const weightOf = (set: PerformedSet) => set.weight ?? 0;
  const weights = sets.map(weightOf);
  const top = loadMode === 'assisted' ? Math.min(...weights) : Math.max(...weights);
  const estimates = sets.flatMap((set) => {
    const load = hasWeight ? setLoad(weightOf(set), loadMode, bodyWeight) : null;
    const reps = set.reps ?? 0;
    const estimate = load === null || reps > MAX_REPS_FOR_HINTS ? null : oneRepMax(load, reps);
    return estimate === null ? [] : [estimate];
  });
  return {
    time,
    weight: hasWeight ? top : null,
    reps: Math.min(
      ...sets.filter((set) => !hasWeight || weightOf(set) === top).map((set) => set.reps ?? 0),
    ),
    load: hasWeight ? setLoad(top, loadMode, bodyWeight) : null,
    oneRepMax: estimates.length > 0 ? Math.max(...estimates) : null,
    sets: sets.length,
    target: parts.find(({ target }) => target)?.target ?? null,
  };
}

/** Reads "8–12", "3 × 8-12 reps" or "10 Wdh.". Null for anything that is not about repetitions. */
export function parseRepTarget(target: string): { low: number; high: number } | null {
  const other = String.raw`(?!\s*(?:[\d.,]*\s*)(?:s|sec|sek|min|h|m|km|kg|lbs?|kcal|%|sets?|sätze|satz)\b|\s*%|\d|[.,]\d)`;
  const range = new RegExp(
    String.raw`(?<![\d.,])(\d{1,2})\s*(?:-|–|—|to|bis)\s*(\d{1,2})${other}`,
    'i',
  ).exec(target);
  const [low, high] = [Number(range?.[1]), Number(range?.[2])];
  if (range && low >= 1 && high > low && high <= 50) return { low, high };
  if (range) return null;
  const single = new RegExp(
    String.raw`^\s*(?:\d{1,2}\s*(?:x|×|\*)\s*)?(\d{1,2})\s*(?:reps?|wdhn?\.?|wiederholungen)?\s*$`,
    'i',
  ).exec(target);
  const reps = Number(single?.[1]);
  return single && reps >= 1 && reps <= 50 ? { low: reps, high: reps + 2 } : null;
}

function repRange(sessions: Session[]): { low: number; high: number } {
  const target = sessions.at(-1)?.target;
  const parsed = target ? parseRepTarget(target) : null;
  if (parsed) return parsed;
  const usual = sessions
    .slice(-10)
    .map(({ reps }) => reps)
    .sort((a, b) => a - b);
  const low = usual[Math.floor((usual.length - 1) / 2)] ?? 1;
  return { low, high: low + 2 };
}

function weightStep(sessions: Session[]): number {
  const weights = [...new Set(sessions.map(({ weight }) => weight ?? 0))].sort((a, b) => a - b);
  const steps = weights
    .map((weight, index) => weight - (weights[index - 1] ?? weight))
    .filter((step) => step >= SMALLEST_STEP);
  return steps.length > 0 ? Math.min(...steps) : DEFAULT_STEP;
}

/** The next heavier weight. Null if there is no support left to take away. */
function nextWeight(session: Session, step: number, exercise: ExerciseFields): number | null {
  if (session.weight === null) return null;
  if (exercise.loadMode !== 'assisted') return session.weight + step;
  return session.weight >= step ? session.weight - step : null;
}

function findProgress(
  exerciseId: string,
  sessions: Session[],
  exercise: ExerciseFields,
): ExerciseHint | null {
  const latest = sessions.at(-1);
  if (!latest) return null;
  const { weight, reps } = latest;
  const { low, high } = repRange(sessions);
  /** Whether the last sessions had the same weight and at least this many repetitions. */
  const reached = (count: number, goal: number) =>
    sessions.length >= count &&
    sessions.slice(-count).every((session) => session.weight === weight && session.reps >= goal);

  const step = weightStep(sessions);
  const next = nextWeight(latest, step, exercise);
  // A large step first needs some more repetitions to become possible.
  const goal = step / (latest.load || weight || step) > 0.1 ? high + 2 : high;
  if (weight !== null && next !== null && reached(2, goal)) {
    return { kind: 'weight', exerciseId, weight, reps, nextWeight: next };
  }
  const canAddReps = next === null || reps < goal;
  if (canAddReps && reached(3, low)) {
    return { kind: 'reps', exerciseId, weight, reps, nextReps: reps + 1 };
  }
  return null;
}

const best = (sessions: Session[]) =>
  Math.max(0, ...sessions.map((session) => session.oneRepMax ?? 0));

function findPlateau(exerciseId: string, sessions: Session[], now: Date): ExerciseHint | null {
  const age = (session: Session) => (now.getTime() - session.time) / DAY_MS;
  const estimated = sessions.filter((session) => session.oneRepMax !== null);
  const recent = estimated.filter((session) => age(session) <= 42);
  const before = estimated.filter((session) => age(session) > 42 && age(session) <= 126);
  if (recent.length < 5 || before.length < 3 || best(recent) > best(before)) return null;
  // Always the same values means that nobody tried to get further.
  if (new Set(recent.map(({ weight, reps }) => `${weight}/${reps}`)).size < 2) return null;
  const averageSets = recent.reduce((sum, { sets }) => sum + sets, 0) / recent.length;
  const advice =
    recent.length / 6 < 1.5 ? 'second_day' : averageSets < 3 ? 'more_sets' : 'rep_range';
  return {
    kind: 'plateau',
    exerciseId,
    best: best(recent),
    previousBest: best(before),
    advice,
  };
}

/** Exercises that got clearly weaker, if there are enough of them to mean something. */
function findFatigue(sessions: Map<string, Session[]>, now: Date): string[] {
  const age = (session: Session) => (now.getTime() - session.time) / DAY_MS;
  let checked = 0;
  const weaker: string[] = [];
  for (const [exerciseId, all] of sessions) {
    const list = all.filter((session) => session.oneRepMax !== null && age(session) <= 63);
    const latest = list.at(-1);
    if (list.length < MIN_SESSIONS || !latest || age(latest) > 21) continue;
    checked += 1;
    const limit = best(list.slice(0, -2)) * 0.95;
    if (list.slice(-2).every((session) => (session.oneRepMax ?? 0) < limit)) {
      weaker.push(exerciseId);
    }
  }
  return weaker.length >= 3 && weaker.length * 2 >= checked ? weaker : [];
}

function findRecord(
  exerciseId: string,
  sessions: Session[],
  exercise: ExerciseFields,
): ExerciseHint | null {
  const latest = sessions.at(-1);
  if (!latest || latest.weight === null || latest.load === null) return null;
  const record = best(sessions);
  // Right after a record, one more repetition would always be the next one.
  if (record === 0 || (latest.oneRepMax ?? 0) >= record) return null;
  const isRecord = (load: number, reps: number) =>
    reps <= MAX_REPS_FOR_HINTS && (oneRepMax(load, reps) ?? 0) > record;
  if (isRecord(latest.load, latest.reps + 1)) {
    const { weight, reps } = latest;
    return { kind: 'record', exerciseId, weight, reps: reps + 1, best: record };
  }
  const step = weightStep(sessions);
  const weight = nextWeight(latest, step, exercise);
  return weight !== null && isRecord(latest.load + step, latest.reps)
    ? { kind: 'record', exerciseId, weight, reps: latest.reps, best: record }
    : null;
}

function setsPerWeek(
  workouts: PerformedWorkout[],
  categories: Map<string, CategoryFields>,
  now: Date,
): WeeklySets[] {
  const start = now.getTime() - VOLUME_WEEKS * 7 * DAY_MS;
  const found = new Map<string | null, { sets: number; days: Set<string> }>();
  // Categories that were trained before, or that matter, stay visible with 0 sets.
  for (const [id, { focus }] of categories) {
    if (focus) found.set(id, { sets: 0, days: new Set() });
  }
  for (const { startedAt, exercises } of workouts) {
    const recent = Date.parse(startedAt) > start;
    for (const { categoryId, sets } of exercises) {
      const entry = found.get(categoryId) ?? { sets: 0, days: new Set() };
      found.set(categoryId, entry);
      const counted = sets.filter(({ kind }) => kind !== 'warmup').length;
      if (!recent || counted === 0) continue;
      entry.sets += counted;
      entry.days.add(new Date(startedAt).toDateString());
    }
  }
  return [...found]
    .map(([categoryId, { sets, days }]) => ({
      categoryId,
      setsPerWeek: sets / VOLUME_WEEKS,
      daysPerWeek: days.size / VOLUME_WEEKS,
    }))
    .sort((a, b) => b.setsPerWeek - a.setsPerWeek);
}
