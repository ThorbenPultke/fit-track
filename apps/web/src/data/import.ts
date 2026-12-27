import type { ExerciseFields } from '@fit-track/contracts';
import { setVolume, trackingOf } from '@fit-track/domain';
import {
  normalizeName,
  type Conversion,
  type ImportedExercise,
  type ImportedWorkout,
} from '@fit-track/importers';
import { catalogueNames, derivedId } from './catalogue.ts';
import { change, type Change, type LocalStore } from './local-store.ts';

export const NEW_EXERCISE = 'new';

/** Id of the exercise in Fit-Track, or NEW_EXERCISE, by normalized name in the file. */
export type ExerciseChoices = Record<string, string>;

const importedId = (profileId: string, kind: string, key: string) =>
  derivedId(profileId, `import/${kind}/${key}`);

async function activeIds(store: LocalStore, table: 'exercises' | 'categories') {
  const rows = await store.db[table].filter((row) => row.fields.deletedAt === null).toArray();
  return new Map(rows.map((row) => [row.id, normalizeName(row.fields.name)]));
}

/** Looks for the same name, then for a starter exercise in the other language. */
export async function matchExercises(
  store: LocalStore,
  profileId: string,
  exercises: ImportedExercise[],
): Promise<ExerciseChoices> {
  const active = await activeIds(store, 'exercises');
  const byName = new Map([...active].map(([id, name]) => [name, id]));
  const starters = (await catalogueNames(profileId, normalizeName)).exercises;
  const choices: ExerciseChoices = {};
  for (const { name } of exercises) {
    const key = normalizeName(name);
    const candidates = [
      byName.get(key),
      // Imported before and renamed since.
      await importedId(profileId, 'exercise', key),
      starters.get(key),
    ];
    choices[key] = candidates.find((id) => id && active.has(id)) ?? NEW_EXERCISE;
  }
  return choices;
}

export interface ImportPreview {
  workouts: { id: string; workout: ImportedWorkout }[];
  /** Workouts that are left alone, because they were imported before. */
  known: number;
  sets: number;
  /** Grams. */
  volume: number;
}

export async function previewImport(
  store: LocalStore,
  profileId: string,
  { workouts, exercises }: Conversion,
  choices: ExerciseChoices,
): Promise<ImportPreview> {
  const ids = await Promise.all(workouts.map(({ key }) => importedId(profileId, 'workout', key)));
  const stored = await store.db.workouts.bulkGet(ids);
  const added = workouts.flatMap((workout, index) => {
    const row = stored[index];
    const id = ids[index];
    return id && (!row || row.fields.deletedAt !== null) ? [{ id, workout }] : [];
  });

  const loadModes = new Map<string, ExerciseFields['loadMode']>();
  for (const exercise of exercises) {
    const key = normalizeName(exercise.name);
    const row = await store.db.exercises.get(choices[key] ?? NEW_EXERCISE);
    loadModes.set(key, row?.fields.loadMode ?? trackingFor(exercise).loadMode);
  }
  let sets = 0;
  let volume = 0;
  for (const { workout } of added) {
    for (const entry of workout.entries) {
      const loadMode = loadModes.get(normalizeName(entry.exercise)) ?? 'external';
      sets += entry.sets.length;
      for (const set of entry.sets) {
        const done = { ...set, completedAt: workout.startedAt };
        volume += setVolume(done, loadMode, workout.bodyWeight);
      }
    }
  }
  return { workouts: added, known: workouts.length - added.length, sets, volume };
}

/** What a new exercise records, judged by the values in the file. */
export function trackingFor({ metrics, assisted }: ImportedExercise) {
  if (assisted) return trackingOf('assisted_reps');
  const has = (...names: string[]) => names.some((name) => (metrics as string[]).includes(name));
  if (has('distance', 'kcal') && !has('weight', 'reps')) return trackingOf('cardio');
  if (has('distance', 'kcal') || (has('duration') && has('reps'))) {
    const loadMode = has('weight') ? ('external' as const) : ('bodyweight' as const);
    return { metrics: [...metrics], loadMode };
  }
  if (has('duration')) return trackingOf(has('weight') ? 'weight_hold' : 'hold');
  return trackingOf(has('weight') ? 'weight_reps' : 'bodyweight_reps');
}

/**
 * Saves the new workouts. All ids are worked out from the file, so importing it again, on any
 * device, changes nothing. Returns the changes that undo the import.
 */
export async function runImport(
  store: LocalStore,
  profileId: string,
  conversion: Conversion,
  choices: ExerciseChoices,
  { workouts }: ImportPreview,
): Promise<Change[]> {
  const needed = new Set(
    workouts.flatMap(({ workout }) =>
      workout.entries.map((entry) => normalizeName(entry.exercise)),
    ),
  );
  const created = await newExercises(
    store,
    profileId,
    conversion.exercises.filter(({ name }) => {
      const key = normalizeName(name);
      return needed.has(key) && (choices[key] ?? NEW_EXERCISE) === NEW_EXERCISE;
    }),
  );
  const exerciseIds = new Map(Object.entries(choices));
  for (const [key, id] of created.ids) exerciseIds.set(key, id);

  const rows = await Promise.all(
    workouts.map(async ({ id: workoutId, workout }) => {
      const { name, note, startedAt, endedAt, bodyWeight, entries } = workout;
      const changes = [
        change('workouts', workoutId, {
          name,
          note,
          startedAt,
          endedAt,
          bodyWeight,
          planId: null,
          deletedAt: null,
        }),
      ];
      for (const [entryIndex, entry] of entries.entries()) {
        const key = normalizeName(entry.exercise);
        const entryId = await importedId(profileId, 'entry', `${workoutId}/${key}`);
        changes.push(
          change('workoutExercises', entryId, {
            workoutId,
            exerciseId: exerciseIds.get(key) ?? '',
            position: entryIndex + 1,
            note: entry.note,
            target: null,
            supersetId: null,
            deletedAt: null,
          }),
        );
        for (const [setIndex, set] of entry.sets.entries()) {
          changes.push(
            change('sets', await importedId(profileId, 'set', `${entryId}/${setIndex}`), {
              ...set,
              workoutExerciseId: entryId,
              position: setIndex + 1,
              completedAt: startedAt,
              deletedAt: null,
            }),
          );
        }
      }
      return changes;
    }),
  );
  await store.write([...created.changes, ...rows.flat()]);

  const deletedAt = new Date().toISOString();
  return [
    ...created.changes.map(({ table, rowId }) => ({ table, rowId, fields: { deletedAt } })),
    ...workouts.map(({ id }) => change('workouts', id, { deletedAt })),
  ];
}

async function newExercises(store: LocalStore, profileId: string, exercises: ImportedExercise[]) {
  const active = await activeIds(store, 'categories');
  const categories = new Map([...active].map(([id, name]) => [name, id]));
  const starters = (await catalogueNames(profileId, normalizeName)).categories;
  const ids = new Map<string, string>();
  const changes: Change[] = [];
  for (const exercise of exercises) {
    const { name, category } = exercise;
    const categoryKey = normalizeName(category);
    let categoryId = categories.get(categoryKey) ?? null;
    if (!categoryId && categoryKey) {
      const starter = starters.get(categoryKey);
      if (starter && active.has(starter)) categoryId = starter;
      else {
        categoryId = await importedId(profileId, 'category', categoryKey);
        changes.push(change('categories', categoryId, { name: category, deletedAt: null }));
      }
      categories.set(categoryKey, categoryId);
    }
    const id = await importedId(profileId, 'exercise', normalizeName(name));
    ids.set(normalizeName(name), id);
    changes.push(
      change('exercises', id, {
        name,
        categoryId,
        ...trackingFor(exercise),
        note: '',
        restSeconds: null,
        deletedAt: null,
      }),
    );
  }
  return { ids, changes };
}

/** Spreadsheet programs on Windows often save neither in UTF-8 nor with a hint about it. */
export function decodeText(data: ArrayBuffer): string {
  const [first, second] = new Uint8Array(data);
  if (first === 0xff && second === 0xfe) return new TextDecoder('utf-16le').decode(data);
  if (first === 0xfe && second === 0xff) return new TextDecoder('utf-16be').decode(data);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return new TextDecoder('windows-1252').decode(data);
  }
}
