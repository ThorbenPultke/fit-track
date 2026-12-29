import type { SuggestedChange, SuggestedPlan } from '@fit-track/contracts';
import { byPosition, nextPosition } from '@fit-track/domain';
import { derivedId } from './catalogue.ts';
import { change, type Change, type LocalRow, type LocalStore } from './local-store.ts';

export type SuggestionRow = LocalRow<'suggestions'>;

/** Everything a suggestion can refer to, by id. Deleted rows are included. */
export interface SuggestionContext {
  exercises: Map<string, LocalRow<'exercises'>['fields']>;
  categories: Map<string, LocalRow<'categories'>['fields']>;
  plans: Map<string, LocalRow<'plans'>>;
  /** Current exercises of each plan in order. */
  planExercises: Map<string, LocalRow<'planExercises'>[]>;
}

export async function loadSuggestions({ db }: LocalStore) {
  const [suggestions, exercises, categories, plans, planExercises] = await Promise.all([
    db.suggestions.filter(({ fields }) => fields.deletedAt === null).toArray(),
    db.exercises.toArray(),
    db.categories.toArray(),
    db.plans.toArray(),
    db.planExercises.filter(({ fields }) => fields.deletedAt === null).toArray(),
  ]);
  const context: SuggestionContext = {
    exercises: new Map(exercises.map(({ id, fields }) => [id, fields])),
    categories: new Map(categories.map(({ id, fields }) => [id, fields])),
    plans: new Map(plans.map((row) => [row.id, row])),
    planExercises: Map.groupBy(planExercises.toSorted(byPosition), ({ fields }) => fields.planId),
  };
  const newest = suggestions.toSorted((a, b) =>
    b.fields.createdAt.localeCompare(a.fields.createdAt),
  );
  return { suggestions: newest, context };
}

/** Whether the row that a change is about is gone. New rows are always possible. */
export function isOutdated(suggested: SuggestedChange, context: SuggestionContext): boolean {
  const gone = (fields: { deletedAt: string | null } | undefined) => fields?.deletedAt !== null;
  switch (suggested.type) {
    case 'change_exercise':
      return gone(context.exercises.get(suggested.exerciseId));
    case 'rename_category':
      return gone(context.categories.get(suggested.categoryId));
    case 'save_plan':
      return !suggested.isNew && gone(context.plans.get(suggested.planId)?.fields);
    default:
      return false;
  }
}

/** Whether somebody edited the plan after the agent had read it. */
export function wasEditedSince(
  plan: SuggestedPlan,
  createdAt: string,
  context: SuggestionContext,
): boolean {
  const current = context.plans.get(plan.planId);
  if (plan.isNew || !current) return false;
  const rows = [current, ...(context.planExercises.get(plan.planId) ?? [])];
  // A clock starts with the time in milliseconds.
  return rows.some(({ clocks }) =>
    Object.values(clocks).some((clock) => Number(clock.slice(0, 15)) > Date.parse(createdAt)),
  );
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Turns a suggestion into ordinary edits. New rows get the same ids on every device, so accepting
 * it twice does not create anything twice.
 */
async function toChanges(
  { id, fields }: SuggestionRow,
  skipped: number[],
  context: SuggestionContext,
): Promise<Change[]> {
  const changes = fields.changes.filter(
    (suggested, index) => !skipped.includes(index) && !isOutdated(suggested, context),
  );
  // Another suggestion may have created the same category or exercise in the meantime.
  const replacements = new Map<string, string>();
  const reuse = (
    newId: string,
    name: string,
    known: Map<string, { name: string; deletedAt: string | null }>,
  ) => {
    const existing = [...known].find(
      ([, row]) => row.deletedAt === null && sameName(row.name, name),
    )?.[0];
    if (existing) replacements.set(newId, existing);
    return existing !== undefined;
  };
  const current = (rowId: string) => replacements.get(rowId) ?? rowId;

  const usedCategories = new Set(
    changes.flatMap((suggested) =>
      suggested.type === 'create_exercise' || suggested.type === 'change_exercise'
        ? [suggested.categoryId]
        : [],
    ),
  );
  const result: Change[] = [];
  for (const suggested of changes) {
    if (suggested.type === 'create_category') {
      const { categoryId, name } = suggested;
      if (!usedCategories.has(categoryId) || reuse(categoryId, name, context.categories)) continue;
      result.push(change('categories', categoryId, { name, deletedAt: null }));
    } else if (suggested.type === 'rename_category') {
      result.push(change('categories', suggested.categoryId, { name: suggested.name }));
    }
  }
  const category = (categoryId: string | null) => categoryId && current(categoryId);
  for (const suggested of changes) {
    if (suggested.type === 'create_exercise') {
      const { exerciseId, name, categoryId, metrics, loadMode, note } = suggested;
      if (reuse(exerciseId, name, context.exercises)) continue;
      result.push(
        change('exercises', exerciseId, {
          name,
          categoryId: category(categoryId),
          metrics,
          loadMode,
          note,
          restSeconds: null,
          deletedAt: null,
        }),
      );
    } else if (suggested.type === 'change_exercise') {
      const { exerciseId, name, categoryId } = suggested;
      result.push(
        change('exercises', exerciseId, {
          ...(name !== undefined && { name }),
          ...(categoryId !== undefined && { categoryId: category(categoryId) }),
        }),
      );
    } else if (suggested.type === 'save_plan') {
      result.push(...(await planChanges(id, suggested, current, context)));
    }
  }
  return result;
}

async function planChanges(
  suggestionId: string,
  plan: SuggestedPlan,
  currentId: (id: string) => string,
  context: SuggestionContext,
): Promise<Change[]> {
  const { planId, isNew, name, note, prefill } = plan;
  const position = nextPosition([...context.plans.values()]);
  const unused = [...(context.planExercises.get(planId) ?? [])];
  const rows = await Promise.all(
    plan.exercises.map(async (exercise, index) => {
      const exerciseId = currentId(exercise.exerciseId);
      const at = unused.findIndex(({ fields }) => fields.exerciseId === exerciseId);
      const kept = at < 0 ? undefined : unused.splice(at, 1)[0];
      const rowId = kept?.id ?? (await derivedId(suggestionId, `plan-exercise/${index}`));
      return change('planExercises', rowId, {
        ...exercise,
        planId,
        exerciseId,
        position: index + 1,
        deletedAt: null,
      });
    }),
  );
  const deletedAt = new Date().toISOString();
  return [
    change('plans', planId, {
      name,
      note,
      prefill,
      ...(isNew && { position, deletedAt: null }),
    }),
    ...rows,
    ...unused.map((row) => change('planExercises', row.id, { deletedAt })),
  ];
}

/** Changes that bring back the current values. New rows are deleted again. */
async function inverseOf({ db }: LocalStore, changes: Change[]): Promise<Change[]> {
  return Promise.all(
    changes.map(async ({ table, rowId, fields }) => {
      const row = await db.table<LocalRow, string>(table).get(rowId);
      const before = row?.fields as Record<string, unknown> | undefined;
      const names = Object.keys(fields);
      return {
        table,
        rowId,
        fields: before
          ? Object.fromEntries(names.map((name) => [name, before[name] ?? null]))
          : { deletedAt: new Date().toISOString() },
      };
    }),
  );
}

async function decide(store: LocalStore, changes: Change[]): Promise<() => void> {
  const inverse = await inverseOf(store, changes);
  await store.write(changes);
  return () => void store.write(inverse);
}

/** Applies a suggestion without the skipped changes. Returns what undoes it. */
export async function acceptSuggestion(
  store: LocalStore,
  suggestion: SuggestionRow,
  skipped: number[],
): Promise<() => void> {
  const { context } = await loadSuggestions(store);
  const outdated = suggestion.fields.changes.flatMap((suggested, index) =>
    isOutdated(suggested, context) ? [index] : [],
  );
  const left = [...new Set([...skipped, ...outdated])].sort((a, b) => a - b);
  return decide(store, [
    ...(await toChanges(suggestion, left, context)),
    change('suggestions', suggestion.id, {
      status: 'accepted',
      skipped: left,
      decidedAt: new Date().toISOString(),
    }),
  ]);
}

export function rejectSuggestion(
  store: LocalStore,
  suggestion: SuggestionRow,
  answer: string,
): Promise<() => void> {
  return decide(store, [
    change('suggestions', suggestion.id, {
      status: 'rejected',
      answer: answer.trim(),
      decidedAt: new Date().toISOString(),
    }),
  ]);
}
