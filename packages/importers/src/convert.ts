import type { SetKind } from '@fit-track/contracts';
import { noValues, type SetValues } from '@fit-track/domain';
import type { ColumnMapping, ImportField, ImportOptions } from './columns.ts';
import type { CsvTable } from './csv.ts';
import { parseDate, parseDuration, parseEnd, parseNumber } from './values.ts';

export interface ImportedSet extends SetValues {
  kind: SetKind;
  note: string;
}

export interface ImportedEntry {
  exercise: string;
  note: string;
  sets: ImportedSet[];
}

export interface ImportedWorkout {
  /** The same for the same workout in every export. */
  key: string;
  name: string;
  note: string;
  startedAt: string;
  endedAt: string;
  /** Grams. */
  bodyWeight: number | null;
  entries: ImportedEntry[];
}

export interface ImportedExercise {
  name: string;
  category: string;
  /** Values that are used at least once. */
  metrics: (keyof SetValues)[];
  /** Weights were negative, as some apps write support. */
  assisted: boolean;
}

export type ImportProblem = 'date' | 'exercise' | 'value' | 'empty';

export interface Conversion {
  workouts: ImportedWorkout[];
  exercises: ImportedExercise[];
  /** Rows that are left out. */
  problems: { line: number; reason: ImportProblem }[];
  /** Sets whose weight was only the body weight. */
  bodyWeightSets: number;
}

const GRAMS = { kg: 1000, lb: 453.59237 };
const METRES = { km: 1000, m: 1, mi: 1609.344 };
const LIMIT: Record<keyof SetValues, number> = {
  weight: 1_000_000,
  reps: 10_000,
  duration: 359_999,
  distance: 1_000_000,
  kcal: 20_000,
};
const metricNames = Object.keys(noValues) as (keyof SetValues)[];

/** Spelling differences that do not make another exercise. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim();
}

export function convert(
  table: CsvTable,
  mapping: ColumnMapping,
  options: ImportOptions,
): Conversion {
  const problems: Conversion['problems'] = [];
  const workouts = new Map<string, ImportedWorkout>();
  const exercises = new Map<string, ImportedExercise>();
  const supported = new Set<ImportedSet>();
  const minutes = (field: ImportField) =>
    /\bmin/i.test(table.header[mapping[field] ?? -1] ?? '') ? 60 : 1;

  for (const row of table.rows) {
    const cell = (field: ImportField) => row.cells[mapping[field] ?? -1] ?? '';
    const problem = (reason: ImportProblem) => problems.push({ line: row.line, reason });

    const start = parseDate(cell('date'), options.dateOrder, cell('time'));
    if (!start) {
      problem('date');
      continue;
    }
    const exerciseName = cell('exercise').slice(0, 120);
    const exerciseKey = normalizeName(exerciseName);
    if (!exerciseKey) {
      problem('exercise');
      continue;
    }
    // Strong writes rest times and notes as rows of their own.
    if (/^(rest timer|note)$/i.test(cell('setOrder'))) continue;
    const set = readSet(cell, options, minutes('duration'));
    if (typeof set === 'string') {
      problem(set);
      continue;
    }

    const key = [cell('date'), cell('time'), cell('workoutName')].join('|');
    let workout = workouts.get(key);
    if (!workout) {
      const seconds = parseDuration(cell('workoutDuration'), minutes('workoutDuration')) ?? 0;
      const end =
        parseEnd(cell('end'), start.date, options.dateOrder) ??
        new Date(start.date.getTime() + Math.min(seconds, 86_400) * 1000);
      const bodyWeight = toGrams(cell('bodyWeight'), options);
      workout = {
        key,
        name: cell('workoutName').slice(0, 120),
        note: cell('workoutNote').slice(0, 5000),
        startedAt: start.date.toISOString(),
        endedAt: (end < start.date ? start.date : end).toISOString(),
        bodyWeight: bodyWeight && bodyWeight > 0 && bodyWeight <= LIMIT.weight ? bodyWeight : null,
        entries: [],
      };
      workouts.set(key, workout);
    }
    let entry = workout.entries.find((other) => normalizeName(other.exercise) === exerciseKey);
    if (!entry) {
      entry = { exercise: exerciseName, note: cell('exerciseNote').slice(0, 5000), sets: [] };
      workout.entries.push(entry);
    }
    entry.sets.push(set.values);
    if (set.assisted) supported.add(set.values);

    if (!exercises.has(exerciseKey)) {
      const category = cell('category').slice(0, 60);
      exercises.set(exerciseKey, { name: exerciseName, category, metrics: [], assisted: false });
    }
  }

  const sorted = [...workouts.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const onlyBodyWeight = findBodyWeightSets(sorted, supported);
  if (!options.keepBodyWeight) {
    for (const [set, workout] of onlyBodyWeight) {
      workout.bodyWeight ??= set.weight;
      set.weight = 0;
      supported.delete(set);
    }
  }
  // Like in the app, a body weight applies until the next one is entered.
  let latest: number | null = null;
  for (const workout of sorted) latest = workout.bodyWeight ??= latest;

  for (const { entries } of sorted) {
    for (const { exercise: name, sets } of entries) {
      const exercise = exercises.get(normalizeName(name));
      if (!exercise) continue;
      for (const set of sets) {
        exercise.assisted ||= supported.has(set);
        for (const metric of metricNames) {
          if (set[metric] && !exercise.metrics.includes(metric)) exercise.metrics.push(metric);
        }
      }
    }
  }

  // Some apps write 0 in every column that an exercise does not use.
  for (const { entries } of workouts.values()) {
    for (const { exercise, sets } of entries) {
      const used = exercises.get(normalizeName(exercise))?.metrics ?? [];
      for (const set of sets) {
        for (const metric of metricNames) if (!used.includes(metric)) set[metric] = null;
      }
    }
  }
  return {
    workouts: sorted,
    exercises: [...exercises.values()],
    problems,
    bodyWeightSets: onlyBodyWeight.size,
  };
}

/**
 * RepCount writes the body weight as the weight of exercises such as dips, and as negative weight
 * for pull-ups. Read literally, that would be twice the body weight, or none at all.
 */
function findBodyWeightSets(workouts: ImportedWorkout[], supported: Set<ImportedSet>) {
  const known = new Set(workouts.flatMap(({ bodyWeight }) => bodyWeight ?? []));
  const lightest = Math.min(...known);
  const byExercise = new Map<string, [ImportedSet, ImportedWorkout][]>();
  for (const workout of workouts) {
    for (const { exercise, sets } of workout.entries) {
      const key = normalizeName(exercise);
      const weighted = sets.flatMap((set): [ImportedSet, ImportedWorkout][] =>
        set.weight ? [[set, workout]] : [],
      );
      byExercise.set(key, [...(byExercise.get(key) ?? []), ...weighted]);
    }
  }
  const found = new Map<ImportedSet, ImportedWorkout>();
  for (const sets of byExercise.values()) {
    // A single match may be chance, such as a bench press with exactly the body weight.
    const always = sets.every(([set]) => !supported.has(set) && known.has(set.weight ?? 0));
    for (const [set, workout] of sets) {
      // Support by the whole body weight would leave nothing to lift.
      if (always || (supported.has(set) && (set.weight ?? 0) >= lightest)) found.set(set, workout);
    }
  }
  return found;
}

function toGrams(text: string, { weightUnit }: ImportOptions): number | null | undefined {
  if (text === '') return null;
  const value = parseNumber(text);
  return value === undefined ? undefined : Math.round(value * GRAMS[weightUnit]);
}

function readSet(
  cell: (field: ImportField) => string,
  options: ImportOptions,
  durationUnit: number,
): { values: ImportedSet; assisted: boolean } | 'value' | 'empty' {
  const number = (field: ImportField, factor = 1) => {
    if (cell(field) === '') return null;
    const value = parseNumber(cell(field));
    return value === undefined ? undefined : Math.round(value * factor);
  };
  const weight = toGrams(cell('weight'), options);
  const values = {
    weight: weight && Math.abs(weight),
    reps: number('reps'),
    duration: cell('duration') === '' ? null : parseDuration(cell('duration'), durationUnit),
    distance: number('distance', METRES[options.distanceUnit]),
    kcal: number('kcal'),
  };
  // Such as a dash, or the rows some apps add for notes and rest times.
  if (metricNames.every((metric) => !values[metric])) {
    return metricNames.some((metric) => values[metric] === undefined) ? 'value' : 'empty';
  }
  for (const metric of metricNames) {
    const value = values[metric];
    if (value === undefined || (value !== null && (value < 0 || value > LIMIT[metric]))) {
      return 'value';
    }
  }
  return {
    values: {
      ...(values as SetValues),
      kind: kindOf(cell('kind') || cell('setOrder')),
      note: cell('setNote').slice(0, 1000),
    },
    assisted: !!weight && weight < 0,
  };
}

function kindOf(text: string): SetKind {
  if (/^(w|warm.*|aufw.*|true|yes|ja)$/i.test(text)) return 'warmup';
  return /^(d|drop.*)$/i.test(text) ? 'drop' : 'working';
}
