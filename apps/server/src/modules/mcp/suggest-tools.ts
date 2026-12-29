import { randomUUID } from 'node:crypto';
import {
  exerciseFieldsSchema,
  planExerciseFieldsSchema,
  planFieldsSchema,
  categoryFieldsSchema,
  suggestionFieldsSchema,
  type SuggestedChange,
  type SuggestionFields,
} from '@fit-track/contracts';
import { presetNames, trackingOf } from '@fit-track/domain';
import { z } from 'zod';
import { sameName, type Context } from './read-tools.ts';
import { ToolError } from './tool-error.ts';
import { isActive } from './training.ts';

const exerciseName = exerciseFieldsSchema.shape.name.trim().min(1);
const categoryName = categoryFieldsSchema.shape.name.trim().min(1);
const planExercise = planExerciseFieldsSchema.shape;

const reason = suggestionFieldsSchema.shape.reason
  .trim()
  .min(1)
  .describe('Why this helps, for the user, in their language and in a few short sentences.');

const newExercise = z.object({
  name: exerciseName,
  category: categoryName
    .nullish()
    .describe('Name of the category. If there is none with this name, it is created, too.'),
  type: z
    .enum(presetNames)
    .describe(
      'What a set records. weight_reps for barbells, dumbbells and machines; bodyweight_plus_reps for body weight with extra weight; assisted_reps for body weight with support; hold for holding or stretching.',
    ),
  note: exerciseFieldsSchema.shape.note.optional(),
});

export const exerciseChangesInput = z.object({
  title: suggestionFieldsSchema.shape.title
    .trim()
    .min(1)
    .describe('A few words, for example "Sort the back exercises".'),
  reason,
  create: z.array(newExercise).max(100).default([]).describe('Exercises that are missing.'),
  change: z
    .array(
      z.object({
        exerciseId: z.uuid(),
        name: exerciseName.optional().describe('Only to rename it.'),
        category: categoryName
          .nullable()
          .optional()
          .describe(
            'Only to move it. A new name creates a category, null removes it from its own.',
          ),
      }),
    )
    .max(100)
    .default([])
    .describe('Exercises to move to another category or to rename. Their history stays.'),
  renameCategories: z
    .array(z.object({ category: categoryName, newName: categoryName }))
    .max(30)
    .default([]),
});

export const planInput = z.object({
  planId: z.uuid().optional().describe('Leave out to suggest a new plan.'),
  name: planFieldsSchema.shape.name.trim().min(1),
  reason,
  note: planFieldsSchema.shape.note.optional().describe('Note in the plan itself.'),
  exercises: z
    .array(
      z.object({
        exerciseId: z.uuid().optional().describe('An existing exercise, see find_exercises.'),
        newExercise: newExercise.optional().describe('Instead of exerciseId, if it is missing.'),
        sets: planExercise.setCount,
        target: planExercise.target.default('').describe('For example "8–12 reps".'),
        note: planExercise.note.default(''),
        weightKg: z.number().min(0).max(1000).optional().describe('Leave out to use last time.'),
        reps: planExercise.reps.unwrap().optional(),
        durationSeconds: planExercise.duration.unwrap().optional(),
        distanceKm: z.number().min(0).max(1000).optional(),
        kcal: planExercise.kcal.unwrap().optional(),
        superset: z
          .string()
          .max(20)
          .optional()
          .describe('Neighbouring exercises with the same label are done as a superset.'),
      }),
    )
    .min(1)
    .max(40)
    .describe('The complete plan in order. For an existing plan, missing exercises are removed.'),
});

/** Collects changes and refers to categories by name, creating those that are missing. */
class ChangeList {
  readonly changes: SuggestedChange[] = [];
  private readonly categories: { id: string; name: string }[];
  private readonly exerciseNames: { id: string; name: string }[];
  private readonly context: Context;

  constructor(context: Context) {
    this.context = context;
    const { rows } = context.training;
    const named = ({ id, fields }: { id: string; fields: { name: string } }) => ({
      id,
      name: fields.name,
    });
    this.categories = rows.categories.filter(isActive).map(named);
    this.exerciseNames = rows.exercises.filter(isActive).map(named);
  }

  existingCategory(name: string) {
    return this.categories.find((category) => sameName(category.name, name));
  }

  category(name: string | null | undefined): string | null {
    if (!name) return null;
    const known = this.existingCategory(name);
    if (known) return known.id;
    const categoryId = randomUUID();
    this.categories.push({ id: categoryId, name });
    this.changes.push({ type: 'create_category', categoryId, name });
    return categoryId;
  }

  renameCategory(from: string, name: string) {
    const category = this.existingCategory(from);
    if (!category) throw new ToolError(`There is no category "${from}".`);
    const other = this.existingCategory(name);
    if (other && other !== category) {
      throw new ToolError(
        `There already is a category "${other.name}". Move the exercises instead.`,
      );
    }
    category.name = name;
    this.changes.push({ type: 'rename_category', categoryId: category.id, name });
  }

  private useName(id: string, name: string) {
    const other = this.exerciseNames.find((known) => known.id !== id && sameName(known.name, name));
    if (other) {
      throw new ToolError(`There already is an exercise "${other.name}" with the id ${other.id}.`);
    }
    const own = this.exerciseNames.find((known) => known.id === id);
    if (own) own.name = name;
    else this.exerciseNames.push({ id, name });
  }

  createExercise(input: z.infer<typeof newExercise>): string {
    const exerciseId = randomUUID();
    this.useName(exerciseId, input.name);
    const categoryId = this.category(input.category);
    const { name, note = '' } = input;
    const tracking = trackingOf(input.type);
    this.changes.push({ type: 'create_exercise', exerciseId, name, categoryId, ...tracking, note });
    return exerciseId;
  }

  requireExercise(id: string) {
    const exercise = this.context.training.rows.exercises.find(
      (row) => row.id === id && isActive(row),
    );
    if (!exercise) throw new ToolError(`No exercise has the id ${id}. Use find_exercises first.`);
    return exercise.fields;
  }

  changeExercise(
    id: string,
    input: { name?: string | undefined; category?: string | null | undefined },
  ) {
    const current = this.requireExercise(id);
    const change: Extract<SuggestedChange, { type: 'change_exercise' }> = {
      type: 'change_exercise',
      exerciseId: id,
    };
    if (input.name !== undefined && input.name !== current.name) {
      this.useName(id, input.name);
      change.name = input.name;
    }
    if (input.category !== undefined) {
      const categoryId = this.category(input.category);
      if (categoryId !== current.categoryId) change.categoryId = categoryId;
    }
    if (change.name !== undefined || change.categoryId !== undefined) this.changes.push(change);
  }
}

type Draft = Pick<SuggestionFields, 'title' | 'reason' | 'changes'>;

export function draftExerciseChanges(
  context: Context,
  input: z.infer<typeof exerciseChangesInput>,
): Draft {
  const list = new ChangeList(context);
  const ids = input.change.map(({ exerciseId }) => exerciseId);
  if (new Set(ids).size < ids.length) throw new ToolError('Change each exercise only once.');
  for (const { category, newName } of input.renameCategories)
    list.renameCategory(category, newName);
  for (const { exerciseId, ...change } of input.change) list.changeExercise(exerciseId, change);
  for (const exercise of input.create) list.createExercise(exercise);
  if (list.changes.length === 0) throw new ToolError('This would not change anything.');
  return { title: input.title, reason: input.reason, changes: list.changes };
}

export function draftPlan(context: Context, input: z.infer<typeof planInput>): Draft {
  const list = new ChangeList(context);
  const current = context.training.rows.plans.find(
    (row) => row.id === input.planId && isActive(row),
  )?.fields;
  if (input.planId && !current) throw new ToolError(`No plan has the id ${input.planId}.`);
  const supersets = new Map<string, string>();
  const exercises = input.exercises.map((entry) => {
    if (Boolean(entry.exerciseId) === Boolean(entry.newExercise)) {
      throw new ToolError('Each exercise needs either exerciseId or newExercise.');
    }
    if (entry.exerciseId) list.requireExercise(entry.exerciseId);
    const exerciseId =
      entry.exerciseId ?? (entry.newExercise ? list.createExercise(entry.newExercise) : '');
    const { superset, sets: setCount, target, note, weightKg, distanceKm } = entry;
    if (superset && !supersets.has(superset)) supersets.set(superset, randomUUID());
    return {
      exerciseId,
      setCount,
      target,
      note,
      supersetId: (superset && supersets.get(superset)) || null,
      weight: weightKg === undefined ? null : Math.round(weightKg * 1000),
      reps: entry.reps ?? null,
      duration: entry.durationSeconds ?? null,
      distance: distanceKm === undefined ? null : Math.round(distanceKm * 1000),
      kcal: entry.kcal ?? null,
    };
  });
  const hasValues = exercises.some(({ weight, reps, duration, distance, kcal }) =>
    [weight, reps, duration, distance, kcal].some((value) => value !== null),
  );
  list.changes.push({
    type: 'save_plan',
    planId: input.planId ?? randomUUID(),
    isNew: !current,
    name: input.name,
    note: input.note ?? current?.note ?? '',
    // Otherwise nobody would see the values.
    prefill: hasValues ? 'plan' : (current?.prefill ?? 'latest'),
    exercises,
  });
  return { title: input.name, reason: input.reason, changes: list.changes };
}
