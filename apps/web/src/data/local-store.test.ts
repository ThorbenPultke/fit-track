import 'fake-indexeddb/auto';
import { SYNC_BATCH_SIZE, syncTables, type SyncResponse } from '@fit-track/contracts';
import { beforeEach, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import { seedCatalogue } from './catalogue.ts';
import { LocalStore, change } from './local-store.ts';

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
  const clock = '000001798398807-0000-00000001';
  const future = Array.from({ length: 300 }, () => ({
    table: 'future',
    rowId: crypto.randomUUID(),
    fields: { x: 1 },
    clocks: { x: clock },
  }));
  const id = await store.create('workouts', workout);
  const known = {
    table: 'workouts',
    rowId: id,
    fields: { name: 'New', note: 'kept' },
    clocks: { name: '999999999999999-0000-00000001', note: '000000000000001-0000-00000001' },
  };
  await store.commit([], answer({ changes: [...future, known, ...future] }));
  expect((await store.db.workouts.get(id))?.fields).toEqual({ ...workout, name: 'New' });
});

it('fetches everything again after an update that adds tables', async () => {
  const profileId = crypto.randomUUID();
  const old = new Dexie(`fit-track-${profileId}`);
  old.version(1).stores({
    workouts: 'id, fields.startedAt',
    outbox: '++seq, id',
    rejected: 'id',
    meta: 'key',
  });
  await old.table('meta').put({ key: 'meta', node: '00000001', clock: null, epoch, cursor: 7 });
  await old.table('workouts').put({ id: 'kept', fields: workout, clocks: {} });
  old.close();

  const updated = new LocalStore(profileId);
  expect(await updated.readState()).toEqual({ epoch, cursor: 0 });
  expect(await updated.db.workouts.count()).toBe(1);
});

it('saves several rows at once or not at all', async () => {
  const id = await store.create('workouts', workout);
  const broken = {
    table: 'sets',
    rowId: null as unknown as string,
    fields: { note: 'x' },
  } as const;
  await expect(store.write([change('workouts', id, { name: 'x' }), broken])).rejects.toThrow();
  expect((await store.db.workouts.get(id))?.fields.name).toBe('Push');
  expect(await store.db.outbox.count()).toBe(1);
});

it('adds the same starter catalogue on every device, and only once', async () => {
  const profileId = crypto.randomUUID();
  const rows = async (language: 'de' | 'en') => {
    const device = new LocalStore(crypto.randomUUID());
    await seedCatalogue(device, profileId, language);
    return device;
  };
  const german = await rows('de');
  const english = await rows('en');
  const ids = async (device: LocalStore) => (await device.db.exercises.toArray()).map((r) => r.id);
  expect(await ids(german)).toEqual(await ids(english));

  const pending = await german.readPending(1000);
  for (const { table, fields, rowId } of pending) {
    expect(syncTables[table as 'exercises'].safeParse(fields).success, String(fields.name)).toBe(
      true,
    );
    expect(rowId).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  }
  expect(new Set(pending.map((mutation) => mutation.rowId)).size).toBe(pending.length);

  const [first] = await german.db.exercises.toArray();
  await german.update('exercises', first?.id ?? '', { name: 'Mine' });
  await german.commit([], answer({ changes: await english.readPending(1000) }));
  await seedCatalogue(german, profileId, 'de');
  expect((await german.db.exercises.get(first?.id ?? ''))?.fields.name).toBe('Mine');
  expect(await german.db.exercises.count()).toBe(await english.db.exercises.count());
});

it('adds later starter categories to existing profiles once', async () => {
  const profileId = crypto.randomUUID();
  const older = async (...own: string[]) => {
    const device = new LocalStore(crypto.randomUUID());
    await device.write([
      change('exercises', crypto.randomUUID(), { name: 'Mine', deletedAt: null }),
      ...own.map((name) => change('categories', crypto.randomUUID(), { name, deletedAt: null })),
    ]);
    await seedCatalogue(device, profileId, 'de');
    return device;
  };
  const names = async (device: LocalStore) =>
    (await device.db.categories.toArray())
      .filter((row) => row.fields.deletedAt === null)
      .map((row) => row.fields.name);

  const device = await older('Brust');
  expect((await names(device)).toSorted()).toEqual(['Brust', 'Stabilität']);
  expect(await names(await older('stabilität '))).toEqual(['stabilität ']);

  const added = await device.db.categories.filter((r) => r.fields.name === 'Stabilität').first();
  await device.update('categories', added?.id ?? '', { deletedAt: '2026-12-27T15:00:00.000Z' });
  await seedCatalogue(device, profileId, 'de');
  expect(await names(device)).toEqual(['Brust']);
});
