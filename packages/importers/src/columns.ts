import type { CsvTable } from './csv.ts';
import { detectDateOrder, parseDate, type DateOrder } from './values.ts';

export const importFields = [
  'date',
  'time',
  'end',
  'workoutDuration',
  'workoutName',
  'workoutNote',
  'bodyWeight',
  'exercise',
  'category',
  'exerciseNote',
  'setOrder',
  'kind',
  'weight',
  'reps',
  'duration',
  'distance',
  'kcal',
  'setNote',
] as const;

export type ImportField = (typeof importFields)[number];

/** Index of the column for each field. */
export type ColumnMapping = Partial<Record<ImportField, number | undefined>>;

export interface ImportOptions {
  dateOrder: DateOrder;
  weightUnit: 'kg' | 'lb';
  distanceUnit: 'km' | 'm' | 'mi';
  /** Keeps a weight that is only the body weight, instead of reading it as "nothing added". */
  keepBodyWeight?: boolean;
}

/** Headings of common apps in English and German, without units and punctuation. */
const HEADINGS: Record<ImportField, string[]> = {
  date: [
    'start time',
    'started at',
    'start date',
    'workout start',
    'workout date',
    'start',
    'date',
    'startzeit',
    'startdatum',
    'beginn',
    'trainingsdatum',
    'datum',
  ],
  time: ['time of day', 'uhrzeit', 'time', 'zeit'],
  end: ['end time', 'ended at', 'end date', 'workout end', 'end', 'endzeit', 'ende'],
  workoutDuration: [
    'workout duration',
    'workout time',
    'total time',
    'trainingsdauer',
    'gesamtdauer',
  ],
  workoutName: [
    'workout name',
    'workout title',
    'title',
    'workout',
    'routine',
    'session',
    'trainingsname',
    'training',
    'einheit',
    'plan',
  ],
  workoutNote: ['workout notes', 'workout note', 'description', 'trainingsnotiz', 'beschreibung'],
  bodyWeight: ['bodyweight', 'body weight', 'körpergewicht'],
  exercise: ['exercise name', 'exercise title', 'exercise', 'übungsname', 'übung', 'name'],
  category: [
    'category',
    'exercise category',
    'muscle group',
    'body part',
    'kategorie',
    'muskelgruppe',
  ],
  exerciseNote: ['exercise notes', 'exercise note', 'übungsnotiz'],
  setOrder: ['set order', 'set index', 'set number', 'set', 'satznummer', 'satz'],
  kind: ['set type', 'warmup', 'warm up', 'is warmup', 'type', 'satzart', 'aufwärmsatz', 'typ'],
  weight: ['weight', 'load', 'gewicht', 'last'],
  reps: ['reps', 'repetitions', 'rep', 'wdh', 'wiederholungen'],
  duration: [
    'set duration',
    'seconds',
    'duration seconds',
    'set time',
    'sekunden',
    'satzdauer',
    'duration',
    'dauer',
  ],
  distance: ['distance', 'distanz', 'strecke', 'entfernung'],
  kcal: ['calories', 'kcal', 'energy', 'kalorien'],
  setNote: ['set notes', 'set note', 'notes', 'note', 'comment', 'notizen', 'notiz', 'kommentar'],
};

const words = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim();

const withoutUnit = (heading: string) =>
  heading.replace(/ (kgs?|lbs?|pounds|km|m|mi|miles|meters|metres|meter|s|sec|sek|min|kcal)$/, '');

/** Guesses which column holds what. Everything can be corrected by the user. */
export function detectColumns({ header, rows }: CsvTable): ColumnMapping {
  const headings = header.map(words);
  const mapping: ColumnMapping = {};
  const taken = new Set<number>();
  const assign = (field: ImportField, index: number) => {
    if (index < 0 || taken.has(index) || mapping[field] !== undefined) return;
    mapping[field] = index;
    taken.add(index);
  };
  for (const field of importFields) {
    for (const name of HEADINGS[field]) {
      assign(field, headings.indexOf(name));
      assign(
        field,
        headings.findIndex((heading) => withoutUnit(heading) === name),
      );
    }
  }

  // RepCount calls the workout just "Name", next to "Exercise".
  if (mapping.exercise !== undefined) assign('workoutName', headings.indexOf('name'));

  const values = (index: number | undefined) =>
    index === undefined ? [] : rows.slice(0, 200).map(({ cells }) => cells[index] ?? '');
  // "Time" is the duration of a set when the date already contains the time.
  if (mapping.time !== undefined) {
    const dated = values(mapping.date).some((value) => parseDate(value, 'dmy')?.hasTime);
    if (dated && mapping.duration === undefined) mapping.duration = mapping.time;
    if (dated) delete mapping.time;
  }
  // "Duration" belongs to the workout if there is another column for sets, or if it is the same
  // on every row of a workout.
  const plain = headings.findIndex((heading) =>
    ['duration', 'dauer'].includes(withoutUnit(heading)),
  );
  if (plain >= 0 && mapping.workoutDuration === undefined) {
    if (mapping.duration !== plain) mapping.workoutDuration = plain;
    else {
      const dates = values(mapping.date);
      const first = values(plain).filter((_, index) => dates[index] === dates[0]);
      if (first.length >= 3 && first[0] !== '' && new Set(first).size === 1) {
        mapping.workoutDuration = plain;
        delete mapping.duration;
      }
    }
  }
  return mapping;
}

export interface DetectedOptions extends ImportOptions {
  /** True if the dates could be read in two ways. */
  dateOrderUnclear: boolean;
}

export function detectOptions(
  { header, rows }: CsvTable,
  mapping: ColumnMapping,
  fallback: DateOrder,
): DetectedOptions {
  const heading = (field: ImportField) => words(header[mapping[field] ?? -1] ?? '');
  const sample = (field: ImportField) => {
    const index = mapping[field];
    return index === undefined ? '' : (rows.find(({ cells }) => cells[index])?.cells[index] ?? '');
  };
  const dates = rows.map(({ cells }) => cells[mapping.date ?? -1] ?? '');
  const order = detectDateOrder(dates);
  const distance = `${heading('distance')} ${words(sample('distance'))}`;
  let distanceUnit: ImportOptions['distanceUnit'] = 'km';
  if (/\b(mi|miles?)\b|\dmi$/.test(distance)) distanceUnit = 'mi';
  else if (/\b(m|meters?|metres?)\b|\dm$/.test(distance)) distanceUnit = 'm';
  return {
    dateOrder: order === 'mdy' || order === 'dmy' ? order : fallback,
    dateOrderUnclear: order === null,
    weightUnit: /(\b|\d)(lbs?|pounds)\b/.test(`${heading('weight')} ${words(sample('weight'))}`)
      ? 'lb'
      : 'kg',
    distanceUnit,
  };
}
