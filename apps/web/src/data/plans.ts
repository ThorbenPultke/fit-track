import { byPosition, nextPosition, noValues, valuesOf, type SetValues } from '@fit-track/domain';
import { change, type LocalRow, type LocalStore } from './local-store.ts';
import type { Entry } from './workouts.ts';

export interface PlanExercise {
  row: LocalRow<'planExercises'>;
  exercise: LocalRow<'exercises'> | undefined;
}

export interface Plan {
  row: LocalRow<'plans'>;
  exercises: PlanExercise[];
  /** Start of the latest workout with this plan. */
  lastUsed: string | null;
}

/** All plans in their own order. */
export async function loadPlans({ db }: LocalStore): Promise<Plan[]> {
  const plans = await db.plans.filter((row) => row.fields.deletedAt === null).toArray();
  const rows = await db.planExercises
    .where('fields.planId')
    .anyOf(plans.map((plan) => plan.id))
    .filter((row) => row.fields.deletedAt === null)
    .toArray();
  const exercises = await db.exercises.bulkGet(rows.map((row) => row.fields.exerciseId));
  const lastUsed = new Map<string, string>();
  // In ascending order, so the latest one stays.
  await db.workouts.orderBy('fields.startedAt').each(({ fields }) => {
    if (fields.planId && fields.deletedAt === null) lastUsed.set(fields.planId, fields.startedAt);
  });
  const byPlan = Map.groupBy(
    rows.map((row, index) => ({ row, exercise: exercises[index] })),
    ({ row }) => row.fields.planId,
  );
  return plans.toSorted(byPosition).map((row) => ({
    row,
    exercises: (byPlan.get(row.id) ?? []).toSorted((a, b) => byPosition(a.row, b.row)),
    lastUsed: lastUsed.get(row.id) ?? null,
  }));
}

/** Last used first, then plans that were never used in their own order. */
export function byLastUse(plans: Plan[]): Plan[] {
  return plans.toSorted((a, b) => (b.lastUsed ?? '').localeCompare(a.lastUsed ?? ''));
}

async function planAtEnd(store: LocalStore, name: string) {
  const others = await store.db.plans.toArray();
  return change('plans', crypto.randomUUID(), {
    name,
    note: '',
    position: nextPosition(others),
    prefill: 'latest',
    deletedAt: null,
  });
}

export async function createPlan(store: LocalStore): Promise<string> {
  const plan = await planAtEnd(store, '');
  await store.write([plan]);
  return plan.rowId;
}

export async function duplicatePlan(store: LocalStore, plan: Plan, name: string): Promise<string> {
  const copy = await planAtEnd(store, name);
  const { note, prefill } = plan.row.fields;
  await store.write([
    { ...copy, fields: { ...copy.fields, note, prefill } },
    ...plan.exercises.map(({ row }) =>
      change('planExercises', crypto.randomUUID(), { ...row.fields, planId: copy.rowId }),
    ),
  ]);
  return copy.rowId;
}

export async function addPlanExercises(store: LocalStore, plan: Plan, exerciseIds: string[]) {
  const first = nextPosition(plan.exercises.map(({ row }) => row));
  await store.write(
    exerciseIds.map((exerciseId, index) =>
      change('planExercises', crypto.randomUUID(), {
        planId: plan.row.id,
        exerciseId,
        position: first + index,
        setCount: 3,
        target: '',
        note: '',
        supersetId: null,
        ...noValues,
        deletedAt: null,
      }),
    ),
  );
}

/** A plan with the exercises of a workout. The values of the heaviest set become the plan. */
export async function planFromWorkout(
  store: LocalStore,
  name: string,
  entries: Entry[],
): Promise<string> {
  const plan = await planAtEnd(store, name);
  await store.write([
    plan,
    ...entries.map(({ row, sets }) => {
      const working = sets.map((set) => set.fields).filter((set) => set.kind !== 'warmup');
      const done = working.filter((set) => set.completedAt !== null);
      const counted = done.length > 0 ? done : working;
      const best = counted.reduce<SetValues>(
        (top, set) => ((set.weight ?? 0) > (top.weight ?? 0) ? set : top),
        counted[0] ?? noValues,
      );
      return change('planExercises', crypto.randomUUID(), {
        planId: plan.rowId,
        exerciseId: row.fields.exerciseId,
        position: row.fields.position,
        setCount: Math.min(Math.max(counted.length, 1), 20),
        target: row.fields.target ?? '',
        note: '',
        supersetId: row.fields.supersetId ?? null,
        ...valuesOf(best),
        deletedAt: null,
      });
    }),
  ]);
  return plan.rowId;
}
