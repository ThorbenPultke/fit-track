import 'fake-indexeddb/auto';
import type { SuggestedChange, SyncFields } from '@fit-track/contracts';
import { noValues } from '@fit-track/domain';
import { beforeEach, expect, it } from 'vitest';
import { LocalStore } from './local-store.ts';
import { loadPlans } from './plans.ts';
import {
  acceptSuggestion,
  loadSuggestions,
  rejectSuggestion,
  wasEditedSince,
} from './suggestions.ts';

let store: LocalStore;
beforeEach(() => {
  store = new LocalStore(crypto.randomUUID());
});

const id = () => crypto.randomUUID();
const tracking = { metrics: ['weight' as const, 'reps' as const], loadMode: 'external' as const };
const planned = { ...noValues, setCount: 3, target: '', note: '', supersetId: null };

const addExercise = (name: string, categoryId: string | null = null) =>
  store.create('exercises', {
    ...tracking,
    name,
    categoryId,
    note: '',
    restSeconds: null,
    deletedAt: null,
  });

async function suggest(changes: SuggestedChange[]) {
  const fields: SyncFields<'suggestions'> = {
    title: 'Test',
    reason: 'Because',
    agent: 'Agent',
    changes,
    status: 'pending',
    skipped: [],
    answer: '',
    createdAt: new Date().toISOString(),
    decidedAt: null,
    deletedAt: null,
  };
  return { id: await store.create('suggestions', fields), fields, clocks: {} };
}

const names = async (table: 'exercises' | 'categories') =>
  (await store.db.table(table).toArray())
    .filter(({ fields }) => fields.deletedAt === null)
    .map(({ fields }) => fields.name as string)
    .sort();
const exercise = async (rowId: string) => (await store.db.exercises.get(rowId))?.fields;

it('sorts exercises, leaves out skipped changes and can be undone', async () => {
  const chest = await store.create('categories', { name: 'Chest', deletedAt: null });
  const squat = await addExercise('Squat', chest);
  const [legs, arms, curl] = [id(), id(), id()];
  const suggestion = await suggest([
    { type: 'create_category', categoryId: legs, name: 'Legs' },
    { type: 'create_category', categoryId: arms, name: 'Arms' },
    { type: 'change_exercise', exerciseId: squat, name: 'Back squat', categoryId: legs },
    {
      type: 'create_exercise',
      exerciseId: curl,
      name: 'Curl',
      categoryId: arms,
      note: '',
      ...tracking,
    },
  ]);

  const undo = await acceptSuggestion(store, suggestion, [3]);
  expect(await exercise(squat)).toMatchObject({ name: 'Back squat', categoryId: legs });
  // Nobody needs the category of the skipped exercise.
  expect(await names('categories')).toEqual(['Chest', 'Legs']);
  expect(await names('exercises')).toEqual(['Back squat']);
  expect((await store.db.suggestions.get(suggestion.id))?.fields).toMatchObject({
    status: 'accepted',
    skipped: [3],
  });

  undo();
  await expect.poll(() => names('categories')).toEqual(['Chest']);
  expect(await exercise(squat)).toMatchObject({ name: 'Squat', categoryId: chest });
  expect((await store.db.suggestions.get(suggestion.id))?.fields.status).toBe('pending');
});

it('uses categories and exercises that were created in the meantime', async () => {
  const first = await suggest([
    { type: 'create_category', categoryId: id(), name: 'Legs' },
    {
      type: 'create_exercise',
      exerciseId: id(),
      name: 'Dips',
      categoryId: null,
      note: '',
      ...tracking,
    },
  ]);
  await acceptSuggestion(store, first, []);
  const legs = await store.create('categories', { name: 'legs', deletedAt: null });
  const squat = await addExercise('Squat');
  const dips = (await store.db.exercises.toArray()).find(
    ({ fields }) => fields.name === 'Dips',
  )?.id;
  const [newLegs, newDips, planId] = [id(), id(), id()];
  await acceptSuggestion(
    store,
    await suggest([
      { type: 'create_category', categoryId: newLegs, name: 'Legs' },
      { type: 'change_exercise', exerciseId: squat, categoryId: newLegs },
      {
        type: 'create_exercise',
        exerciseId: newDips,
        name: 'dips',
        categoryId: null,
        note: '',
        ...tracking,
      },
      {
        type: 'save_plan',
        planId,
        isNew: true,
        name: 'Push',
        note: '',
        prefill: 'latest',
        exercises: [{ ...planned, exerciseId: newDips }],
      },
    ]),
    [],
  );
  expect(await exercise(squat)).toMatchObject({ categoryId: legs });
  expect(await names('exercises')).toEqual(['Dips', 'Squat']);
  expect((await loadPlans(store))[0]?.exercises[0]?.row.fields.exerciseId).toBe(dips);
});

it('replaces a plan but keeps the rows of exercises that stay', async () => {
  const [bench, dips, press] = await Promise.all(
    ['Bench', 'Dips', 'Press'].map((n) => addExercise(n)),
  );
  if (!bench || !dips || !press) throw new Error('missing');
  const plan = (exercises: string[], planId: string, isNew: boolean): SuggestedChange => ({
    type: 'save_plan',
    planId,
    isNew,
    name: 'Push',
    note: '',
    prefill: 'latest',
    exercises: exercises.map((exerciseId) => ({ ...planned, exerciseId })),
  });
  const planId = id();
  const created = await suggest([plan([bench, dips], planId, true)]);
  await acceptSuggestion(store, created, []);
  // A second device that has not synced yet creates the same rows.
  await acceptSuggestion(store, created, []);
  const [before] = await loadPlans(store);
  expect(before?.exercises.map(({ exercise: row }) => row?.id)).toEqual([bench, dips]);

  const undo = await acceptSuggestion(
    store,
    await suggest([plan([press, bench], planId, false)]),
    [],
  );
  const [after] = await loadPlans(store);
  expect(after?.exercises.map(({ exercise: row }) => row?.id)).toEqual([press, bench]);
  expect(after?.exercises[1]?.row.id).toBe(before?.exercises[0]?.row.id);
  undo();
  await expect
    .poll(async () => (await loadPlans(store))[0]?.exercises.map(({ exercise: row }) => row?.id))
    .toEqual([bench, dips]);
});

it('skips what no longer exists and notices later edits', async () => {
  const gone = await addExercise('Gone');
  const plan = await store.create('plans', {
    name: 'Push',
    note: '',
    position: 1,
    prefill: 'latest',
    deletedAt: null,
  });
  const change: SuggestedChange = {
    type: 'save_plan',
    planId: plan,
    isNew: false,
    name: 'Push',
    note: '',
    prefill: 'latest',
    exercises: [{ ...planned, exerciseId: gone }],
  };
  await store.update('exercises', gone, { deletedAt: new Date().toISOString() });
  const suggestion = await suggest([{ type: 'change_exercise', exerciseId: gone, name: 'Back' }]);
  await acceptSuggestion(store, suggestion, []);
  expect(await exercise(gone)).toMatchObject({ name: 'Gone' });

  const { context } = await loadSuggestions(store);
  expect(wasEditedSince(change, new Date(Date.now() + 60_000).toISOString(), context)).toBe(false);
  expect(wasEditedSince(change, new Date(Date.now() - 60_000).toISOString(), context)).toBe(true);
});

it('passes on why a suggestion was rejected', async () => {
  const suggestion = await suggest([{ type: 'create_category', categoryId: id(), name: 'Legs' }]);
  await rejectSuggestion(store, suggestion, ' Not now ');
  expect((await store.db.suggestions.get(suggestion.id))?.fields).toMatchObject({
    status: 'rejected',
    answer: 'Not now',
  });
  expect(await names('categories')).toEqual([]);
});
