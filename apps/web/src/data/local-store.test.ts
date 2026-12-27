import 'fake-indexeddb/auto';
import { SYNC_BATCH_SIZE, type SyncResponse } from '@fit-track/contracts';
import { beforeEach, expect, it, vi } from 'vitest';
import { LocalStore } from './local-store.ts';

const epoch = '6f1c1a52-3f3a-4d55-9d5b-0a4b9a0f7f10';
const workout = {
  name: 'Push',
  note: '',
  startedAt: '2026-12-27T15:00:00.000Z',
  endedAt: null,
  deletedAt: null,
};
const answer = (extra: Partial<SyncResponse> = {}): SyncResponse => ({
  epoch,
  cursor: 1,
  hasMore: false,
  rejected: [],
  changes: [],
  ...extra,
});

let store: LocalStore;
beforeEach(() => {
  store = new LocalStore(crypto.randomUUID());
});

it('saves a change together with its outbox entry', async () => {
  store.onChange = vi.fn();
  const id = await store.create('workouts', workout);
  await store.update('workouts', id, { note: 'good' });

  expect((await store.db.workouts.get(id))?.fields).toEqual({ ...workout, note: 'good' });
  const pending = await store.readPending(SYNC_BATCH_SIZE);
  expect(pending.map((mutation) => mutation.fields)).toEqual([workout, { note: 'good' }]);
  expect(store.onChange).toHaveBeenCalledTimes(2);
});

it('keeps changes made while a sync is running', async () => {
  const id = await store.create('workouts', workout);
  const sent = await store.readPending(SYNC_BATCH_SIZE);
  await store.update('workouts', id, { name: 'Pull' });
  await store.commit(sent, answer({ changes: sent }));

  expect((await store.db.workouts.get(id))?.fields.name).toBe('Pull');
  expect(await store.db.outbox.count()).toBe(1);
  expect(await store.readState()).toEqual({ epoch, cursor: 1 });
});

it('sets rejected changes aside', async () => {
  await store.create('workouts', workout);
  const sent = await store.readPending(SYNC_BATCH_SIZE);
  await store.commit(sent, answer({ rejected: [{ id: sent[0]?.id ?? '', reason: 'invalid' }] }));

  expect(await store.db.outbox.count()).toBe(0);
  expect(await store.db.rejected.toArray()).toMatchObject([{ reason: 'invalid', fields: workout }]);
});

it('queues every row again after the server was restored', async () => {
  const ids = [await store.create('workouts', workout), await store.create('workouts', workout)];
  await store.update('workouts', ids[0] ?? '', { note: 'x' });
  await store.commit(await store.readPending(SYNC_BATCH_SIZE), answer({ cursor: 9 }));
  await store.restart(epoch);

  const pending = await store.readPending(SYNC_BATCH_SIZE);
  expect(pending.map((mutation) => mutation.rowId).toSorted()).toEqual(ids.toSorted());
  expect(await store.readState()).toEqual({ epoch, cursor: 0 });
});

it('ignores tables that only a newer version knows', async () => {
  const change = { table: 'future', rowId: crypto.randomUUID(), fields: {}, clocks: {} };
  await expect(store.commit([], answer({ changes: [change] }))).resolves.toBeUndefined();
});
