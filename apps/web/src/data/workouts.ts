import type { ExerciseFields, SetFields, WorkoutFields } from '@fit-track/contracts';
import { byPosition, nextPosition, summarize } from '@fit-track/domain';
import { change, type Change, type LocalRow, type LocalStore } from './local-store.ts';

export type SetRow = LocalRow<'sets'>;
export type WorkoutRow = LocalRow<'workouts'>;

/** One exercise of a workout with its sets in order. */
export interface Entry {
  row: LocalRow<'workoutExercises'>;
  exercise: LocalRow<'exercises'> | undefined;
  sets: SetRow[];
}

const exists = (row: { fields: { deletedAt: string | null } }) => row.fields.deletedAt === null;
const now = () => new Date().toISOString();

export async function loadEntries(
  { db }: LocalStore,
  workoutIds: string[],
): Promise<Map<string, Entry[]>> {
  const rows = await db.workoutExercises
    .where('fields.workoutId')
    .anyOf(workoutIds)
    .filter(exists)
    .toArray();
  const [exercises, sets] = await Promise.all([
    db.exercises.bulkGet(rows.map((row) => row.fields.exerciseId)),
    db.sets
      .where('fields.workoutExerciseId')
      .anyOf(rows.map((row) => row.id))
      .filter(exists)
      .toArray(),
  ]);
  const setsByEntry = Map.groupBy(sets.toSorted(byPosition), (set) => set.fields.workoutExerciseId);
  const entries = rows.map((row, index) => ({
    row,
    exercise: exercises[index],
    sets: setsByEntry.get(row.id) ?? [],
  }));
  entries.sort((a, b) => byPosition(a.row, b.row));
  return Map.groupBy(entries, (entry) => entry.row.fields.workoutId);
}

export function summaryOf(entries: Entry[], bodyWeight: number | null | undefined) {
  return summarize(
    entries.map(({ exercise, sets }) => ({
      loadMode: exercise?.fields.loadMode ?? 'external',
      sets: sets.map((set) => set.fields),
    })),
    bodyWeight ?? null,
  );
}

/** The completed sets of the latest earlier workout with this exercise. */
export async function lastPerformance(
  { db }: LocalStore,
  exerciseId: string,
  workout: { id: string; startedAt: string },
): Promise<{ startedAt: string; sets: SetRow[] } | null> {
  const rows = await db.workoutExercises
    .where('fields.exerciseId')
    .equals(exerciseId)
    .filter((row) => exists(row) && row.fields.workoutId !== workout.id)
    .toArray();
  const workouts = await db.workouts.bulkGet(rows.map((row) => row.fields.workoutId));
  const earlier = rows
    .flatMap((row, index) => {
      const found = workouts[index];
      if (!found || !exists(found) || found.fields.startedAt > workout.startedAt) return [];
      return [{ id: row.id, startedAt: found.fields.startedAt }];
    })
    .toSorted((a, b) => (a.startedAt < b.startedAt ? 1 : -1));

  for (const { id, startedAt } of earlier) {
    const sets = await db.sets
      .where('fields.workoutExerciseId')
      .equals(id)
      .filter((set) => exists(set) && set.fields.completedAt !== null)
      .toArray();
    if (sets.length > 0) return { startedAt, sets: sets.toSorted(byPosition) };
  }
  return null;
}

export async function startWorkout(store: LocalStore): Promise<string> {
  const latest = await store.db.workouts
    .orderBy('fields.startedAt')
    .reverse()
    .filter((row) => exists(row) && row.fields.bodyWeight != null)
    .first();
  return store.create('workouts', {
    name: '',
    note: '',
    startedAt: now(),
    endedAt: null,
    bodyWeight: latest?.fields.bodyWeight ?? null,
    deletedAt: null,
  });
}

const emptySet = {
  kind: 'working',
  weight: null,
  reps: null,
  duration: null,
  distance: null,
  kcal: null,
} as const;

function suggestedSet(
  workoutExerciseId: string,
  position: number,
  from: Pick<SetFields, keyof typeof emptySet>,
): Change {
  const { kind, weight, reps, duration, distance, kcal } = from;
  return change('sets', crypto.randomUUID(), {
    workoutExerciseId,
    position,
    kind,
    weight,
    reps,
    duration,
    distance,
    kcal,
    note: '',
    completedAt: null,
    deletedAt: null,
  });
}

/** Adds exercises with the sets of the last time as suggestions. */
export async function addExercises(
  store: LocalStore,
  workout: { id: string; startedAt: string },
  exerciseIds: string[],
) {
  const existing = await store.db.workoutExercises
    .where('fields.workoutId')
    .equals(workout.id)
    .filter(exists)
    .toArray();
  const first = nextPosition(existing);
  const changes = await Promise.all(
    exerciseIds.map(async (exerciseId, index) => {
      const id = crypto.randomUUID();
      const last = await lastPerformance(store, exerciseId, workout);
      const suggestions = last ? last.sets.map((set) => set.fields) : [emptySet];
      return [
        change('workoutExercises', id, {
          workoutId: workout.id,
          exerciseId,
          position: first + index,
          note: '',
          deletedAt: null,
        }),
        ...suggestions.map((set, at) => suggestedSet(id, at + 1, set)),
      ];
    }),
  );
  await store.write(changes.flat());
}

/** Adds a set with the values of the one before. */
export async function addSet(store: LocalStore, { row, sets }: Entry) {
  const last = sets.at(-1)?.fields ?? emptySet;
  const kind = last.kind === 'drop' ? 'drop' : 'working';
  await store.write([suggestedSet(row.id, nextPosition(sets), { ...last, kind })]);
}

/** Whether a set has enough values to be confirmed with one tap. */
export function isFilled(set: SetFields, metrics: ExerciseFields['metrics']): boolean {
  return metrics.includes('reps')
    ? set.reps !== null
    : metrics.some((metric) => set[metric] !== null);
}

const FORGOTTEN_MS = 60 * 60_000;

/** Now, or the time of the last set if finishing was forgotten for more than an hour. */
export function suggestedEnd(workout: WorkoutFields, entries: Entry[]): string {
  const last = entries
    .flatMap((entry) => entry.sets.map((set) => set.fields.completedAt ?? ''))
    .reduce((latest, time) => (time > latest ? time : latest), '');
  const forgotten = last > workout.startedAt && Date.now() - Date.parse(last) > FORGOTTEN_MS;
  return forgotten ? last : now();
}

/** Ends the workout. Suggestions that nobody confirmed are confirmed or removed. */
export async function finishWorkout(
  store: LocalStore,
  workoutId: string,
  entries: Entry[],
  { endedAt, confirmOpen }: { endedAt: string; confirmOpen: boolean },
) {
  const changes = entries.flatMap(({ row, exercise, sets }) => {
    const open = sets.filter((set) => set.fields.completedAt === null);
    const confirmed = confirmOpen
      ? open.filter((set) => isFilled(set.fields, exercise?.fields.metrics ?? []))
      : [];
    // An exercise that was skipped leaves with its suggestions, unless it has a note.
    const skipped = open.length === sets.length && confirmed.length === 0 && !row.fields.note;
    return [
      ...confirmed.map((set) => change('sets', set.id, { completedAt: endedAt })),
      ...open
        .filter((set) => !confirmed.includes(set))
        .map((set) => change('sets', set.id, { deletedAt: now() })),
      ...(skipped ? [change('workoutExercises', row.id, { deletedAt: now() })] : []),
    ];
  });
  await store.write([change('workouts', workoutId, { endedAt }), ...changes]);
}
