import 'fake-indexeddb/auto';
import { trackingOf } from '@fit-track/domain';
import { beforeEach, expect, it } from 'vitest';
import { change, LocalStore } from './local-store.ts';
import {
  addExercises,
  addSet,
  finishWorkout,
  lastPerformance,
  loadEntries,
  startWorkout,
  suggestedEnd,
} from './workouts.ts';

let store: LocalStore;
let exerciseId: string;
beforeEach(async () => {
  store = new LocalStore(crypto.randomUUID());
  exerciseId = await store.create('exercises', {
    name: 'Squat',
    categoryId: null,
    ...trackingOf('weight_reps'),
    note: '',
    restSeconds: null,
    deletedAt: null,
  });
});

const entriesOf = async (id: string) => (await loadEntries(store, [id])).get(id) ?? [];

/** A finished workout with one completed set per weight. */
async function record(startedAt: string, weights: number[]) {
  const id = await startWorkout(store);
  await store.update('workouts', id, { startedAt });
  await addExercises(store, { id, startedAt }, [exerciseId]);
  for (let index = 1; index < weights.length; index++) {
    const [entry] = await entriesOf(id);
    if (entry && entry.sets.length < weights.length) await addSet(store, entry);
  }
  const [entry] = await entriesOf(id);
  await store.write(
    weights.map((weight, index) =>
      change('sets', entry?.sets[index]?.id ?? '', { weight, reps: 5, completedAt: startedAt }),
    ),
  );
  await finishWorkout(store, id, await entriesOf(id), { endedAt: startedAt, confirmOpen: false });
  return id;
}

it('suggests the latest earlier performance, not the one entered last', async () => {
  await record('2026-12-20T10:00:00.000Z', [100_000, 105_000]);
  await record('2026-12-10T10:00:00.000Z', [90_000]);
  const deleted = await record('2026-12-22T10:00:00.000Z', [1000]);
  await store.update('workouts', deleted, { deletedAt: '2026-12-23T10:00:00.000Z' });

  const id = await startWorkout(store);
  const startedAt = '2026-12-27T10:00:00.000Z';
  await addExercises(store, { id, startedAt }, [exerciseId]);
  const [entry] = await entriesOf(id);
  expect(entry?.sets.map(({ fields }) => [fields.weight, fields.reps, fields.completedAt])).toEqual(
    [
      [100_000, 5, null],
      [105_000, 5, null],
    ],
  );
  const before = await lastPerformance(store, exerciseId, {
    id: 'other',
    startedAt: '2026-12-15T10:00:00.000Z',
  });
  expect(before?.sets.map((set) => set.fields.weight)).toEqual([90_000]);
});

it('removes skipped exercises when finishing and keeps those with a note', async () => {
  await record('2026-12-20T10:00:00.000Z', [100_000]);
  const id = await startWorkout(store);
  const workout = { id, startedAt: '2026-12-27T10:00:00.000Z' };
  await addExercises(store, workout, [exerciseId, exerciseId]);
  const [first] = await entriesOf(id);
  await store.update('workoutExercises', first?.row.id ?? '', { note: 'machine was taken' });
  await finishWorkout(store, id, await entriesOf(id), {
    endedAt: workout.startedAt,
    confirmOpen: false,
  });
  const left = await entriesOf(id);
  expect(left.map((entry) => [entry.row.id, entry.sets.length])).toEqual([[first?.row.id, 0]]);
});

it('confirms open sets on request, but never empty ones', async () => {
  const id = await startWorkout(store);
  await addExercises(store, { id, startedAt: '2026-12-27T10:00:00.000Z' }, [exerciseId]);
  const [entry] = await entriesOf(id);
  if (entry) await addSet(store, entry);
  await store.update('sets', entry?.sets[0]?.id ?? '', { weight: 50_000, reps: 5 });
  const endedAt = '2026-12-27T11:00:00.000Z';
  await finishWorkout(store, id, await entriesOf(id), { endedAt, confirmOpen: true });
  const [after] = await entriesOf(id);
  expect(after?.sets.map((set) => set.fields.completedAt)).toEqual([endedAt]);
});

it('ends a forgotten workout with its last set', async () => {
  const id = await record('2026-12-20T10:00:00.000Z', [100_000]);
  const fields = (await store.db.workouts.get(id))?.fields;
  if (!fields) throw new Error('missing');
  const entries = await entriesOf(id);
  const started = { ...fields, startedAt: '2026-12-20T09:00:00.000Z' };
  expect(suggestedEnd(started, entries)).toBe('2026-12-20T10:00:00.000Z');
  expect(Date.parse(suggestedEnd(started, []))).toBeGreaterThan(Date.now() - 5000);
});
