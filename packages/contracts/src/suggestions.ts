import { z } from 'zod';
import {
  categoryFieldsSchema,
  exerciseFieldsSchema,
  planExerciseFieldsSchema,
  planFieldsSchema,
} from './rows.ts';
import { instantSchema, textSchema } from './values.ts';

const exercise = exerciseFieldsSchema.shape;

export const suggestedPlanExerciseSchema = planExerciseFieldsSchema.omit({
  planId: true,
  position: true,
  deletedAt: true,
});

export type SuggestedPlanExercise = z.infer<typeof suggestedPlanExerciseSchema>;

/**
 * One step of a suggestion. New rows already have their id, so accepting a suggestion on two
 * devices creates them only once.
 */
export const suggestedChangeSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('create_category'),
    categoryId: z.uuid(),
    name: categoryFieldsSchema.shape.name,
  }),
  z.strictObject({
    type: z.literal('rename_category'),
    categoryId: z.uuid(),
    name: categoryFieldsSchema.shape.name,
  }),
  z.strictObject({
    type: z.literal('create_exercise'),
    exerciseId: z.uuid(),
    name: exercise.name,
    categoryId: exercise.categoryId,
    metrics: exercise.metrics,
    loadMode: exercise.loadMode,
    note: exercise.note,
  }),
  z.strictObject({
    type: z.literal('change_exercise'),
    exerciseId: z.uuid(),
    /** Left out if it stays the same. */
    name: exercise.name.optional(),
    categoryId: exercise.categoryId.optional(),
  }),
  z.strictObject({
    type: z.literal('save_plan'),
    planId: z.uuid(),
    isNew: z.boolean(),
    name: planFieldsSchema.shape.name,
    note: planFieldsSchema.shape.note,
    prefill: planFieldsSchema.shape.prefill,
    /** The complete plan in order. Exercises that are missing here are removed from it. */
    exercises: z.array(suggestedPlanExerciseSchema).min(1).max(40),
  }),
]);

export type SuggestedChange = z.infer<typeof suggestedChangeSchema>;
export type SuggestedPlan = Extract<SuggestedChange, { type: 'save_plan' }>;

export const suggestionStates = ['pending', 'accepted', 'rejected'] as const;
export const MAX_SUGGESTED_CHANGES = 200;

export const suggestionFieldsSchema = z.strictObject({
  title: textSchema(120),
  reason: textSchema(2000),
  /** Name of the agent that made it. */
  agent: textSchema(60),
  changes: z.array(suggestedChangeSchema).min(1).max(MAX_SUGGESTED_CHANGES),
  status: z.enum(suggestionStates),
  /** Positions of the changes that were left out when the rest was accepted. */
  skipped: z.array(z.number().int().min(0)).max(MAX_SUGGESTED_CHANGES),
  /** Why it was rejected, for the agent. */
  answer: textSchema(500),
  createdAt: instantSchema,
  decidedAt: instantSchema.nullable(),
  deletedAt: instantSchema.nullable(),
});

export type SuggestionFields = z.infer<typeof suggestionFieldsSchema>;
