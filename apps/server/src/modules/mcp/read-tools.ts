import type { SetFields } from '@fit-track/contracts';
import {
  WEEKLY_SETS_GOAL,
  bestResult,
  byPosition,
  exerciseResults,
  findInsights,
  measuresOf,
  setVolume,
  type Hint,
  type Measure,
} from '@fit-track/domain';
import { addDays, localTime, nextStart, startOf, weekday } from './local-date.ts';
import { ToolError } from './tool-error.ts';
import {
  categoryName,
  describeSet,
  describeValues,
  entriesOf,
  exerciseType,
  isActive,
  kg,
  round,
  totalsOf,
  type Training,
} from './training.ts';

export interface Context {
  training: Training;
  timeZone: string;
  now: Date;
}

interface Period {
  from?: string | undefined;
  to?: string | undefined;
}

const inPeriod = (date: string, { from, to }: Period) =>
  (!from || date >= from) && (!to || date <= to);

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();

export const sameName = (a: string, b: string) => fold(a) === fold(b);

function requireExercise({ training }: Context, id: string) {
  const exercise = training.history.exercises.get(id);
  if (!exercise) throw new ToolError(`No exercise has the id ${id}. Use find_exercises first.`);
  return exercise;
}

const nameOf = ({ training }: Context, exerciseId: string) =>
  training.history.exercises.get(exerciseId)?.name ?? 'Unknown exercise';

function summarizeWorkout(context: Context, id: string) {
  const { training, timeZone } = context;
  const workout = training.rows.workouts.find((row) => row.id === id && isActive(row));
  if (!workout) throw new ToolError(`No workout has the id ${id}. Use list_workouts first.`);
  const { name, startedAt, endedAt, bodyWeight } = workout.fields;
  const { date, time } = localTime(startedAt, timeZone);
  const entries = entriesOf(training, id);
  return {
    entries,
    fields: workout.fields,
    summary: {
      workoutId: id,
      date,
      weekday: weekday(date),
      startTime: time,
      name: name || 'Workout',
      ...(endedAt === null
        ? { stillRunning: true }
        : { minutes: Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60_000) }),
      ...totalsOf(entries, bodyWeight ?? null),
    },
  };
}

function newestWorkouts({ training, timeZone }: Context, period: Period = {}) {
  return training.rows.workouts
    .filter(
      (row) => isActive(row) && inPeriod(localTime(row.fields.startedAt, timeZone).date, period),
    )
    .sort((a, b) => b.fields.startedAt.localeCompare(a.fields.startedAt));
}

const listed = (context: Context, id: string) => {
  const { summary, entries } = summarizeWorkout(context, id);
  return { ...summary, exercises: entries.map(({ exercise }) => exercise?.name ?? 'Unknown') };
};

export function getOverview(context: Context) {
  const { training, timeZone, now } = context;
  const { history, rows } = training;
  const today = localTime(now, timeZone);
  const all = newestWorkouts(context);
  const since = (days: number) => ({ from: addDays(today.date, -days) });
  const weighed = history.workouts.findLast(({ bodyWeight }) => bodyWeight !== null);
  const active = rows.exercises.filter(isActive);
  const first = all.at(-1);
  return {
    today: { ...today, weekday: weekday(today.date), timeZone },
    workouts: {
      total: all.length,
      last28Days: newestWorkouts(context, since(27)).length,
      last365Days: newestWorkouts(context, since(364)).length,
      first: first ? localTime(first.fields.startedAt, timeZone).date : null,
    },
    latestWorkouts: all.slice(0, 5).map(({ id }) => listed(context, id)),
    bodyWeight: weighed?.bodyWeight
      ? { weightKg: kg(weighed.bodyWeight), date: localTime(weighed.startedAt, timeZone).date }
      : null,
    categories: [...history.categories].map(([categoryId, { name, focus }]) => ({
      categoryId,
      name,
      exercises: active.filter(({ fields }) => fields.categoryId === categoryId).length,
      ...(focus && { focus: true }),
    })),
    exercisesWithoutCategory: active.filter(
      ({ fields }) => categoryName(training, fields.categoryId) === null,
    ).length,
    plans: rows.plans.filter(isActive).length,
    pendingSuggestions: rows.suggestions.filter(
      (row) => isActive(row) && row.fields.status === 'pending',
    ).length,
  };
}

function describeHint(context: Context, hint: Hint) {
  const weight = (grams: number) => `${kg(grams)} kg`;
  switch (hint.kind) {
    case 'break':
      return {
        kind: hint.kind,
        text: `No workout for ${hint.days} days. Start with about ${hint.percent} % less weight.`,
      };
    case 'fatigue': {
      const names = hint.exerciseIds.map((id) => nameOf(context, id));
      return {
        kind: hint.kind,
        text: `More than 5 % weaker twice in a row in: ${names.join(', ')}. An easier week with about half the sets may help.`,
      };
    }
    case 'focus': {
      const name = categoryName(context.training, hint.categoryId);
      return {
        kind: hint.kind,
        category: name,
        text: `${round(hint.setsPerWeek)} sets per week, although this category is a focus. The goal is ${WEEKLY_SETS_GOAL}.`,
      };
    }
  }
  const about = {
    kind: hint.kind,
    exerciseId: hint.exerciseId,
    exercise: nameOf(context, hint.exerciseId),
  };
  const mode = context.training.history.exercises.get(hint.exerciseId)?.loadMode;
  const load = (grams: number) =>
    `${weight(grams)}${mode === 'assisted' ? ' of support' : mode === 'bodyweight_plus' ? ' of extra weight' : ''}`;
  switch (hint.kind) {
    case 'reps':
      return {
        ...about,
        text: `${hint.reps} reps${hint.weight === null ? '' : ` with ${load(hint.weight)}`} or more in 3 sessions in a row. Try ${hint.nextReps}.`,
      };
    case 'weight':
      return {
        ...about,
        text: `Upper end of the rep range reached with ${load(hint.weight)} in 2 sessions in a row. Try ${load(hint.nextWeight)}.`,
      };
    case 'plateau': {
      const advice = {
        second_day: 'train it on a second day per week',
        more_sets: 'add one more set',
        rep_range: 'use a different rep range',
      }[hint.advice];
      return {
        ...about,
        text: `Estimated one-rep max of the last 6 weeks (${weight(hint.best)}) is not above the 12 weeks before (${weight(hint.previousBest)}). Change one thing: ${advice}.`,
      };
    }
    case 'record':
      return {
        ...about,
        text: `${hint.reps} reps with ${load(hint.weight)} would be a new best estimated one-rep max (so far ${weight(hint.best)}).`,
      };
  }
}

export function getInsights(context: Context) {
  const { hints, weeklySets } = findInsights(context.training.history, context.now);
  return {
    hints: hints.map((hint) => describeHint(context, hint)),
    setsPerWeek: {
      period: 'average of the last 4 weeks, without warm-ups',
      goodStimulusForGrowth: WEEKLY_SETS_GOAL,
      categories: weeklySets.map(({ categoryId, setsPerWeek, daysPerWeek }) => ({
        category: categoryName(context.training, categoryId) ?? 'No category',
        setsPerWeek: round(setsPerWeek),
        daysPerWeek: round(daysPerWeek),
        ...(categoryId &&
          context.training.history.categories.get(categoryId)?.focus && { focus: true }),
      })),
    },
  };
}

export function listWorkouts(
  context: Context,
  input: Period & { exerciseId?: string | undefined; limit: number },
) {
  const { exerciseId, limit } = input;
  if (exerciseId) requireExercise(context, exerciseId);
  const containing = new Set(
    context.training.rows.workoutExercises
      .filter((row) => isActive(row) && row.fields.exerciseId === exerciseId)
      .map((row) => row.fields.workoutId),
  );
  const found = newestWorkouts(context, input).filter(
    ({ id }) => !exerciseId || containing.has(id),
  );
  return {
    total: found.length,
    workouts: found.slice(0, limit).map(({ id }) => listed(context, id)),
    ...(found.length > limit && { note: `Only the newest ${limit}. Use "to" to see older ones.` }),
  };
}

export function getWorkout(context: Context, { workoutId }: { workoutId: string }) {
  const { summary, entries, fields } = summarizeWorkout(context, workoutId);
  const plan = context.training.rows.plans.find(({ id }) => id === fields.planId);
  return {
    ...summary,
    ...(fields.bodyWeight && { bodyWeightKg: kg(fields.bodyWeight) }),
    ...(plan && { plan: plan.fields.name }),
    ...(fields.note && { note: fields.note }),
    exercises: entries.map(({ entry, exercise, sets }) => ({
      exerciseId: entry.exerciseId,
      name: exercise?.name ?? 'Unknown exercise',
      ...(entry.target && { target: entry.target }),
      ...(entry.note && { note: entry.note }),
      ...(entry.supersetId && { superset: entry.supersetId.slice(0, 4) }),
      sets: sets.map(describeSet),
    })),
  };
}

export function findExercises(
  context: Context,
  input: { search?: string | undefined; category?: string | undefined; limit: number },
) {
  const { training, timeZone } = context;
  const words = fold(input.search ?? '').split(/\s+/);
  const usage = new Map<string, { sessions: number; last: string }>();
  for (const { startedAt, exercises } of training.history.workouts) {
    for (const id of new Set(exercises.map(({ exerciseId }) => exerciseId))) {
      usage.set(id, { sessions: (usage.get(id)?.sessions ?? 0) + 1, last: startedAt });
    }
  }
  const found = training.rows.exercises
    .filter(isActive)
    .map(({ id, fields }) => ({ id, fields, category: categoryName(training, fields.categoryId) }))
    .filter(({ fields }) => words.every((word) => fold(fields.name).includes(word)))
    .filter(({ category }) => !input.category || sameName(category ?? '', input.category))
    .sort(
      (a, b) =>
        (usage.get(b.id)?.sessions ?? 0) - (usage.get(a.id)?.sessions ?? 0) ||
        a.fields.name.localeCompare(b.fields.name),
    );
  return {
    total: found.length,
    exercises: found.slice(0, input.limit).map(({ id, fields, category }) => {
      const used = usage.get(id);
      return {
        exerciseId: id,
        name: fields.name,
        category,
        type: exerciseType(fields),
        sessions: used?.sessions ?? 0,
        ...(used && { lastTime: localTime(used.last, timeZone).date }),
        ...(fields.note && { note: fields.note }),
      };
    }),
    ...(found.length > input.limit && { note: `Only the ${input.limit} most used ones.` }),
  };
}

const units: Record<Measure, { name: string; convert: (value: number) => number }> = {
  oneRepMax: { name: 'estimatedOneRepMaxKg', convert: (value) => round(value / 1000) },
  weight: { name: 'weightKg', convert: kg },
  assistance: { name: 'lowestSupportKg', convert: kg },
  reps: { name: 'reps', convert: (value) => value },
  volume: { name: 'volumeOfWorkoutKg', convert: (value) => Math.round(value / 1000) },
  duration: { name: 'durationSeconds', convert: (value) => value },
  distance: { name: 'distanceKm', convert: (value) => round(value / 1000, 3) },
  kcal: { name: 'kcal', convert: (value) => value },
};

export function getExerciseHistory(
  context: Context,
  input: Period & {
    exerciseId: string;
    minWeightKg?: number | undefined;
    minReps?: number | undefined;
    limit: number;
  },
) {
  const { training, timeZone } = context;
  const exercise = requireExercise(context, input.exerciseId);
  const measures = measuresOf(exercise);
  const all = exerciseResults(training.history.workouts, input.exerciseId);
  const dated = all.map((result) => ({ ...result, ...localTime(result.startedAt, timeZone) }));
  const setsOf = (workoutId: string) =>
    training.history.workouts
      .find(({ id }) => id === workoutId)
      ?.exercises.filter(({ exerciseId }) => exerciseId === input.exerciseId)
      .flatMap(({ sets }) => sets) ?? [];
  const matches = (set: Pick<SetFields, 'kind' | 'weight' | 'reps'>) =>
    set.kind !== 'warmup' &&
    (input.minWeightKg === undefined || (set.weight ?? 0) >= input.minWeightKg * 1000) &&
    (input.minReps === undefined || (set.reps ?? 0) >= input.minReps);
  const found = dated
    .filter(({ date, workoutId }) => inPeriod(date, input) && setsOf(workoutId).some(matches))
    .reverse();
  const values = (result: (typeof all)[number]) =>
    Object.fromEntries(
      measures.flatMap((measure) => {
        const value = result.values[measure];
        // Weight and repetitions already stand in the sets.
        return value === undefined || ['weight', 'assistance', 'reps'].includes(measure)
          ? []
          : [[units[measure].name, units[measure].convert(value)]];
      }),
    );
  return {
    exerciseId: input.exerciseId,
    name: exercise.name,
    category: categoryName(training, exercise.categoryId),
    type: exerciseType(exercise),
    ...(exercise.note && { note: exercise.note }),
    records: measures.flatMap((measure) => {
      const record = bestResult(all, measure);
      if (!record) return [];
      const { name, convert } = units[measure];
      return [{ [name]: convert(record.value), date: localTime(record.startedAt, timeZone).date }];
    }),
    totalSessions: all.length,
    matchingSessions: found.length,
    sessions: found.slice(0, input.limit).map((result) => ({
      date: result.date,
      workoutId: result.workoutId,
      ...values(result),
      sets: setsOf(result.workoutId).map(describeSet),
    })),
    ...(found.length > input.limit && {
      note: `Only the newest ${input.limit}. Use "to" to see older ones.`,
    }),
  };
}

const MAX_PERIODS = 120;
const MAX_VOLUME_ROWS = 400;

export function getTrainingVolume(
  context: Context,
  input: Period & {
    per: 'week' | 'month' | 'total';
    by: 'nothing' | 'category' | 'exercise';
    category?: string | undefined;
  },
) {
  const { training, timeZone, now } = context;
  const { per, by } = input;
  const to = input.to ?? localTime(now, timeZone).date;
  const from = input.from ?? addDays(to, per === 'month' ? -364 : -83);
  if (from > to) throw new ToolError('"from" must not be after "to".');
  if (
    input.category &&
    ![...training.history.categories.values()].some(({ name }) =>
      sameName(name, input.category ?? ''),
    )
  ) {
    throw new ToolError(`There is no category "${input.category}". get_overview lists them.`);
  }
  const starts: string[] = [];
  if (per === 'total') starts.push(from);
  else {
    for (let at = startOf(from, per); at <= to; at = nextStart(at, per)) {
      if (starts.push(at) > MAX_PERIODS) throw new ToolError('Choose a shorter period or "month".');
    }
  }
  const groups = new Map<
    string,
    { sets: number; grams: number; days: Set<string>; workouts: number }
  >();
  const add = (key: string, date: string, sets: number, grams: number, isNew: boolean) => {
    const group = groups.get(key) ?? { sets: 0, grams: 0, days: new Set(), workouts: 0 };
    groups.set(key, group);
    group.sets += sets;
    group.grams += grams;
    group.days.add(date);
    if (isNew) group.workouts += 1;
  };
  for (const { startedAt, exercises, bodyWeight } of training.history.workouts) {
    const { date } = localTime(startedAt, timeZone);
    if (!inPeriod(date, { from, to })) continue;
    const start = per === 'total' ? from : startOf(date, per);
    const seen = new Set<string>();
    for (const { exerciseId, categoryId, loadMode, sets } of exercises) {
      const category = categoryName(training, categoryId);
      if (input.category && !sameName(category ?? '', input.category)) continue;
      const counted = sets.filter(({ kind }) => kind !== 'warmup');
      const grams = counted.reduce((sum, set) => sum + setVolume(set, loadMode, bodyWeight), 0);
      const label = { nothing: '', category: category ?? 'No category', exercise: exerciseId }[by];
      const key = `${start}|${label}`;
      add(key, date, counted.length, grams, !seen.has(key));
      seen.add(key);
    }
  }
  if (groups.size > MAX_VOLUME_ROWS) {
    throw new ToolError('That is too much for one answer. Choose a shorter period or "total".');
  }
  const describe = (group = { sets: 0, grams: 0, days: new Set<string>(), workouts: 0 }) => ({
    workouts: group.workouts,
    days: group.days.size,
    sets: group.sets,
    volumeKg: Math.round(group.grams / 1000),
  });
  return {
    from,
    to,
    note: 'Sets and volume are without warm-ups. A week starts on Monday; the first and last period can be incomplete.',
    periods: starts.map((start) => ({
      start,
      ...(by === 'nothing'
        ? describe(groups.get(`${start}|`))
        : {
            groups: [...groups]
              .filter(([key]) => key.startsWith(`${start}|`))
              .sort(([, a], [, b]) => b.sets - a.sets)
              .map(([key, group]) => {
                const label = key.slice(start.length + 1);
                return {
                  ...(by === 'exercise'
                    ? { exerciseId: label, name: nameOf(context, label) }
                    : { category: label }),
                  ...describe(group),
                };
              }),
          }),
    })),
  };
}

export function getPlans(context: Context, { planId }: { planId?: string | undefined }) {
  const { rows, history } = context.training;
  const found = rows.plans
    .filter((row) => isActive(row) && (!planId || row.id === planId))
    .sort(byPosition);
  if (planId && found.length === 0) throw new ToolError(`No plan has the id ${planId}.`);
  return {
    plans: found.map(({ id, fields }) => {
      const used = newestWorkouts(context).filter((workout) => workout.fields.planId === id);
      return {
        planId: id,
        name: fields.name,
        ...(fields.note && { note: fields.note }),
        workouts: used.length,
        ...(used[0] && { lastTime: localTime(used[0].fields.startedAt, context.timeZone).date }),
        exercises: rows.planExercises
          .filter((row) => isActive(row) && row.fields.planId === id)
          .sort(byPosition)
          .map((row) => ({
            exerciseId: row.fields.exerciseId,
            name: history.exercises.get(row.fields.exerciseId)?.name ?? 'Unknown exercise',
            sets: row.fields.setCount,
            ...(row.fields.target && { target: row.fields.target }),
            ...(row.fields.note && { note: row.fields.note }),
            ...describeValues(row.fields),
            ...(row.fields.supersetId && { superset: row.fields.supersetId.slice(0, 4) }),
          })),
      };
    }),
  };
}

export function listSuggestions({ training, timeZone }: Context, { limit }: { limit: number }) {
  const found = training.rows.suggestions
    .filter(isActive)
    .sort((a, b) => b.fields.createdAt.localeCompare(a.fields.createdAt));
  return {
    total: found.length,
    suggestions: found.slice(0, limit).map(({ id, fields }) => ({
      suggestionId: id,
      date: localTime(fields.createdAt, timeZone).date,
      agent: fields.agent,
      title: fields.title,
      status: fields.status,
      ...(fields.answer && { answerOfTheUser: fields.answer }),
      changes: fields.changes.map((change, index) => ({
        ...describeChange(change),
        ...(fields.status === 'accepted' && fields.skipped.includes(index) && { declined: true }),
      })),
    })),
  };
}

function describeChange(
  change: Training['rows']['suggestions'][number]['fields']['changes'][number],
) {
  if (change.type !== 'save_plan') return change;
  const { type, planId, name, exercises } = change;
  return { type, planId, name, exercises: exercises.length };
}
