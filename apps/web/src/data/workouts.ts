import type {
  ExerciseFields,
  SetFields,
  WorkoutExerciseFields,
  WorkoutFields,
} from '@fit-track/contracts';
import {
  byPosition,
  nextPosition,
  noValues,
  suggestSets,
  summarize,
  valuesOf,
  type SuggestedSet,
} from '@fit-track/domain';
import { change, type Change, type LocalRow, type LocalStore } from './local-store.ts';
import type { Plan } from './plans.ts';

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

async function newWorkout(store: LocalStore, fields: Partial<WorkoutFields>): Promise<Change> {
  const latest = await store.db.workouts
    .orderBy('fields.startedAt')
    .reverse()
    .filter((row) => exists(row) && row.fields.bodyWeight != null)
    .first();
  return change('workouts', crypto.randomUUID(), {
    name: '',
    note: '',
    startedAt: now(),
    endedAt: null,
    bodyWeight: latest?.fields.bodyWeight ?? null,
    planId: null,
    deletedAt: null,
    ...fields,
  });
}

export async function startWorkout(store: LocalStore): Promise<string> {
  const workout = await newWorkout(store, {});
  await store.write([workout]);
  return workout.rowId;
}

/** Starts a workout as a copy of the plan, with suggested values for every set. */
export async function startPlan(store: LocalStore, plan: Plan): Promise<string> {
  const { name, prefill } = plan.row.fields;
  const workout = await newWorkout(store, { name, planId: plan.row.id });
  const reference = { id: workout.rowId, startedAt: now() };
  const exercises = await Promise.all(
    plan.exercises.map(async ({ row: { fields } }) => {
      const last = await lastPerformance(store, fields.exerciseId, reference);
      const suggestions = suggestSets(last?.sets.map((set) => set.fields) ?? [], {
        prefill,
        setCount: fields.setCount,
        values: valuesOf(fields),
      });
      return newEntry(workout.rowId, fields, suggestions);
    }),
  );
  await store.write([workout, ...exercises.flat()]);
  return workout.rowId;
}

function newEntry(
  workoutId: string,
  from: Pick<WorkoutExerciseFields, 'exerciseId' | 'position'> & Partial<WorkoutExerciseFields>,
  suggestions: SuggestedSet[],
): Change[] {
  const id = crypto.randomUUID();
  return [
    change('workoutExercises', id, {
      workoutId,
      exerciseId: from.exerciseId,
      position: from.position,
      note: from.note ?? '',
      target: from.target || null,
      supersetId: from.supersetId ?? null,
      deletedAt: null,
    }),
    ...suggestions.map((set, index) => suggestedSet(id, index + 1, set)),
  ];
}

function suggestedSet(workoutExerciseId: string, position: number, from: SuggestedSet): Change {
  return change('sets', crypto.randomUUID(), {
    workoutExerciseId,
    position,
    kind: from.kind,
    ...valuesOf(from),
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
      const last = await lastPerformance(store, exerciseId, workout);
      const suggestions = suggestSets(last?.sets.map((set) => set.fields) ?? []);
      return newEntry(workout.id, { exerciseId, position: first + index }, suggestions);
    }),
  );
  await store.write(changes.flat());
}

/** Adds a set with the values of the one before. */
export async function addSet(store: LocalStore, { row, sets }: Entry) {
  const last = sets.at(-1)?.fields;
  const values = last ? valuesOf(last) : noValues;
  const kind = last?.kind === 'drop' ? 'drop' : 'working';
  await store.write([suggestedSet(row.id, nextPosition(sets), { ...values, kind })]);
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
  const planId = (await store.db.workouts.get(workoutId))?.fields.planId;
  const planned = planId
    ? await store.db.planExercises.where('fields.planId').equals(planId).toArray()
    : [];
  const plannedNotes = new Set(planned.map((row) => row.fields.note));
  const changes = entries.flatMap(({ row, exercise, sets }) => {
    const ownNote = row.fields.note !== '' && !plannedNotes.has(row.fields.note);
    const open = sets.filter((set) => set.fields.completedAt === null);
    const confirmed = confirmOpen
      ? open.filter((set) => isFilled(set.fields, exercise?.fields.metrics ?? []))
      : [];
    // An exercise that was skipped leaves with its suggestions, unless a note was written.
    const skipped = open.length === sets.length && confirmed.length === 0 && !ownNote;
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
