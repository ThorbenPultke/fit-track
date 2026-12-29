import { randomUUID } from 'node:crypto';
import {
  epochChangedSchema,
  syncResponseSchema,
  type Mutation,
  type SyncRequest,
} from '@fit-track/contracts';
import {
  mergeFields,
  synchronize,
  type SyncTransport,
  type VersionedFields,
} from '@fit-track/sync';
import { MemoryStorage } from '@fit-track/sync/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../../app.ts';
import { loadConfig } from '../../config.ts';
import { openDatabase } from '../../db/database.ts';
import { profiles, serverMeta, workouts } from '../../db/schema.ts';

const database = openDatabase(loadConfig(process.env));
const app = buildApp({
  db: database.db,
  allowedHosts: ['localhost'],
  version: 'test',
  updaterUrl: undefined,
  pingDatabase: database.ping,
});

beforeAll(() => database.migrate());
afterAll(async () => {
  await app.close();
  await database.close();
});

const emptyWorkout = {
  name: 'Push',
  note: '',
  startedAt: '2026-12-27T15:00:00.000Z',
  endedAt: null,
  deletedAt: null,
};

async function saveProfile(id: string) {
  const response = await app.inject({
    method: 'PUT',
    url: `/api/profiles/${id}`,
    headers: { host: 'localhost' },
    body: { name: 'Test' },
  });
  expect(response.statusCode).toBe(200);
}

async function createProfile() {
  const id = randomUUID();
  await saveProfile(id);
  return id;
}

function post(profileId: string, body: object) {
  return app.inject({
    method: 'POST',
    url: `/api/profiles/${profileId}/sync`,
    headers: { host: 'localhost' },
    body,
  });
}

/** `loseResponse` simulates a connection that drops after the server has saved the changes. */
function transport(profileId: string, loseResponse = () => false): SyncTransport {
  return {
    async sync(request: SyncRequest) {
      const response = await post(profileId, request);
      if (loseResponse()) throw new Error('connection lost');
      if (response.statusCode === 409) {
        return { kind: 'epoch_changed', epoch: epochChangedSchema.parse(response.json()).epoch };
      }
      expect(response.statusCode).toBe(200);
      return { kind: 'ok', response: syncResponseSchema.parse(response.json()) };
    },
    ensureProfile: () => saveProfile(profileId),
  };
}

let nodes = 0;
function device(now: () => number = Date.now) {
  return new MemoryStorage((++nodes).toString(16).padStart(8, '0'), now, randomUUID);
}

function request(mutations: Mutation[], extra: object = {}) {
  return { protocol: 1, epoch: null, cursor: 0, mutations, ...extra };
}

it('sets invalid changes aside and applies the rest', async () => {
  const profileId = await createProfile();
  const phone = device();
  const rowId = randomUUID();
  const unknownField = phone.write('workouts', rowId, { ...emptyWorkout, extra: 1 });
  const missingFields = phone.write('workouts', randomUUID(), { name: 'Only a name' });
  const nulCharacter = phone.write('workouts', randomUUID(), { ...emptyWorkout, name: 'a\0b' });
  const yearZero = phone.write('workouts', randomUUID(), {
    ...emptyWorkout,
    startedAt: '0000-01-01T00:00:00.000Z',
  });
  const unknownTable = phone.write('secrets', randomUUID(), {});
  const valid = phone.write('workouts', randomUUID(), emptyWorkout);

  const response = await post(
    profileId,
    request([unknownField, missingFields, nulCharacter, yearZero, unknownTable, valid]),
  );
  const body = syncResponseSchema.parse(response.json());

  expect(body.rejected).toEqual([
    { id: unknownField.id, reason: 'invalid_fields' },
    { id: missingFields.id, reason: 'incomplete_row' },
    { id: nulCharacter.id, reason: 'invalid_value' },
    { id: yearZero.id, reason: 'invalid_value' },
    { id: unknownTable.id, reason: 'unknown_table' },
  ]);
  expect(body.changes).toMatchObject([{ rowId: valid.rowId, fields: emptyWorkout }]);
});

it('does not let one profile change or read rows of another', async () => {
  const [owner, other] = [await createProfile(), await createProfile()];
  const created = device().write('workouts', randomUUID(), emptyWorkout);
  await post(owner, request([created]));

  const attack = device().write('workouts', created.rowId, { name: 'Changed' });
  const response = syncResponseSchema.parse((await post(other, request([attack]))).json());
  expect(response.rejected).toEqual([{ id: attack.id, reason: 'foreign_row' }]);
  expect(response.changes).toEqual([]);
});

it('reports unknown profiles and unsupported protocol versions', async () => {
  expect((await post(randomUUID(), request([]))).statusCode).toBe(404);
  expect((await post(randomUUID(), { protocol: 99 })).statusCode).toBe(426);
});

it('transfers more rows than fit in one batch', async () => {
  const profileId = await createProfile();
  const [phone, desktop] = [device(), device()];
  for (let i = 0; i < 1230; i++) phone.write('workouts', randomUUID(), emptyWorkout);
  await synchronize(phone, transport(profileId));
  await synchronize(desktop, transport(profileId));
  expect(desktop.rows.size).toBe(1230);
});

it('never skips changes written at the same time', async () => {
  const profileId = await createProfile();
  const devices = Array.from({ length: 6 }, () => device());
  await Promise.all(
    devices.map(async (current) => {
      for (let i = 0; i < 8; i++) {
        current.write('workouts', randomUUID(), emptyWorkout);
        await synchronize(current, transport(profileId));
      }
    }),
  );
  for (const current of devices) {
    await synchronize(current, transport(profileId));
    expect(current.rows.size).toBe(48);
  }
});

/** Small seeded generator, so that a failure can be repeated. */
function random(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * max);
  };
}

it.each([1, 2, 3, 4, 5, 6])(
  'brings all devices to the same state without losing edits (seed %i)',
  async (seed) => {
    const profileId = await createProfile();
    const pick = random(seed);
    const start = Date.UTC(2026, 11, 27);
    let time = start;
    // Device clocks are wrong by up to an hour in either direction.
    const devices = [0, -3_600_000, 3_600_000].map((skew) => device(() => time + skew));
    const expected = new Map<string, VersionedFields>();
    let backup: (typeof workouts.$inferSelect)[] = [];
    let backupRev = 0;

    const write = (current: MemoryStorage, rowId: string, fields: Record<string, unknown>) => {
      const mutation = current.write('workouts', rowId, fields);
      expected.set(rowId, mergeFields(expected.get(rowId), mutation));
    };

    for (let step = 0; step < 150; step++) {
      time += pick(5000);
      if (step === 50) {
        backup = await database.db.select().from(workouts).where(eq(workouts.profileId, profileId));
        const [profile] = await database.db
          .select()
          .from(profiles)
          .where(eq(profiles.id, profileId));
        backupRev = profile?.rev ?? 0;
        expect(backup.length).toBeGreaterThan(0);
      }
      if (step === 100) {
        // Restore the older backup, as the updater will do after a failed update.
        await database.db.transaction(async (tx) => {
          await tx.delete(workouts).where(eq(workouts.profileId, profileId));
          await tx.insert(workouts).values(backup);
          await tx.update(profiles).set({ rev: backupRev }).where(eq(profiles.id, profileId));
          await tx.update(serverMeta).set({ syncEpoch: randomUUID() });
        });
      }

      const current = devices[pick(devices.length)] as MemoryStorage;
      const known = [...current.rows.keys()];
      const rowId = known[pick(known.length)];
      const action = pick(10);

      if (action < 2 || rowId === undefined) write(current, randomUUID(), emptyWorkout);
      else if (action < 4) write(current, rowId, { note: `note ${step}` });
      else if (action < 5) write(current, rowId, { name: `name ${step}` });
      else if (action < 6) {
        const deletedAt = pick(3) === 0 ? null : new Date(time).toISOString();
        write(current, rowId, { deletedAt });
      } else {
        await synchronize(
          current,
          transport(profileId, () => pick(4) === 0),
        ).catch(() => undefined);
      }
    }

    for (const current of [...devices, ...devices]) {
      await synchronize(current, transport(profileId));
    }
    const fresh = device();
    await synchronize(fresh, transport(profileId));
    for (const current of [...devices, fresh]) {
      const rows = new Map(
        [...current.rows].map(([id, { fields, clocks }]) => [id, { fields, clocks }]),
      );
      const wanted = new Map(
        [...expected].map(([id, { fields, clocks }]) => [id, { fields, clocks }]),
      );
      expect(rows).toEqual(wanted);
      expect(current.outbox).toEqual([]);
      expect(current.rejected).toEqual([]);
    }
  },
);

it('deletes a profile with its data, and no device brings it back', async () => {
  const [profileId, otherId] = [await createProfile(), await createProfile()];
  const [phone, other] = [device(), device()];
  phone.write('workouts', randomUUID(), emptyWorkout);
  other.write('workouts', randomUUID(), emptyWorkout);
  await synchronize(phone, transport(profileId));
  await synchronize(other, transport(otherId));

  const remove = () =>
    app.inject({
      method: 'DELETE',
      url: `/api/profiles/${profileId}`,
      headers: { host: 'localhost' },
    });
  expect((await remove()).statusCode).toBe(204);
  expect((await remove()).statusCode).toBe(204);
  const left = (id: string) =>
    database.db.select().from(workouts).where(eq(workouts.profileId, id));
  expect([(await left(profileId)).length, (await left(otherId)).length]).toEqual([0, 1]);

  // Both a device that knows the profile and one that opens it for the first time.
  const { epoch, cursor } = await phone.readState();
  for (const state of [
    { epoch, cursor },
    { epoch: null, cursor: 0 },
  ]) {
    const response = await post(profileId, { protocol: 1, ...state, mutations: [] });
    expect([response.statusCode, response.json()]).toEqual([404, { code: 'profile_not_found' }]);
  }
});

it('recovers completely when the server database was lost', async () => {
  const profileId = await createProfile();
  const phone = device();
  phone.write('workouts', randomUUID(), emptyWorkout);
  await synchronize(phone, transport(profileId));

  await database.db.delete(profiles).where(eq(profiles.id, profileId));
  await database.db.update(serverMeta).set({ syncEpoch: randomUUID() });
  await synchronize(phone, transport(profileId));

  const desktop = device();
  await synchronize(desktop, transport(profileId));
  expect([...desktop.rows.keys()]).toEqual([...phone.rows.keys()]);
});

it('syncs exercises and sets with every kind of value', async () => {
  const profileId = await createProfile();
  const phone = device();
  const desktop = device();
  const [exerciseId, workoutId, entryId, setId] = Array.from({ length: 4 }, () => randomUUID());
  const rows = {
    exercises: {
      name: 'Klimmzüge',
      categoryId: null,
      metrics: ['weight', 'reps'],
      loadMode: 'bodyweight_plus',
      note: '',
      restSeconds: 120,
      deletedAt: null,
    },
    workoutExercises: { workoutId, exerciseId, position: 1.5, note: '', deletedAt: null },
    sets: {
      workoutExerciseId: entryId,
      position: 1,
      kind: 'working',
      weight: 2500,
      reps: 8,
      duration: null,
      distance: null,
      kcal: null,
      note: 'easy',
      completedAt: '2026-12-27T15:05:00.000Z',
      deletedAt: null,
    },
    workouts: { ...emptyWorkout, bodyWeight: 80_500 },
  };
  // Children first: a restored server may receive rows in any order.
  phone.write('sets', setId ?? '', rows.sets);
  phone.write('workoutExercises', entryId ?? '', rows.workoutExercises);
  phone.write('exercises', exerciseId ?? '', rows.exercises);
  phone.write('workouts', workoutId ?? '', rows.workouts);
  await synchronize(phone, transport(profileId));
  await synchronize(desktop, transport(profileId));

  expect(phone.rejected).toEqual([]);
  expect(desktop.rows.get(setId ?? '')?.fields).toEqual(rows.sets);
  expect(desktop.rows.get(entryId ?? '')?.fields).toEqual(rows.workoutExercises);
  expect(desktop.rows.get(exerciseId ?? '')?.fields).toEqual(rows.exercises);
  expect(desktop.rows.get(workoutId ?? '')?.fields).toEqual(rows.workouts);
});

it('keeps the body weight when an older client edits the workout', async () => {
  const profileId = await createProfile();
  const updated = device();
  const older = device();
  const workoutId = randomUUID();
  older.write('workouts', workoutId, emptyWorkout);
  await synchronize(older, transport(profileId));
  await synchronize(updated, transport(profileId));
  updated.write('workouts', workoutId, { bodyWeight: 80_000 });
  await synchronize(updated, transport(profileId));
  older.write('workouts', workoutId, { note: 'from the old app' });
  await synchronize(older, transport(profileId));
  await synchronize(updated, transport(profileId));

  expect(older.rejected).toEqual([]);
  expect(updated.rows.get(workoutId)?.fields).toEqual({
    ...emptyWorkout,
    note: 'from the old app',
    bodyWeight: 80_000,
  });
});

it('syncs plans and the plan fields of a workout', async () => {
  const profileId = await createProfile();
  const phone = device();
  const desktop = device();
  const planId = randomUUID();
  const rows = {
    plans: { name: 'Push', note: '', position: 1, prefill: 'latest', deletedAt: null },
    planExercises: {
      planId,
      exerciseId: randomUUID(),
      position: 2.5,
      setCount: 4,
      target: '8–10',
      note: '',
      supersetId: randomUUID(),
      weight: 60_000,
      reps: 10,
      duration: null,
      distance: null,
      kcal: null,
      deletedAt: null,
    },
    workouts: { ...emptyWorkout, bodyWeight: null, planId },
    workoutExercises: {
      workoutId: randomUUID(),
      exerciseId: randomUUID(),
      position: 1,
      note: '',
      target: '8–10',
      supersetId: randomUUID(),
      deletedAt: null,
    },
  };
  const ids = Object.entries(rows).map(([table, fields]) => {
    const id = randomUUID();
    phone.write(table, id, fields);
    return [id, fields] as const;
  });
  await synchronize(phone, transport(profileId));
  await synchronize(desktop, transport(profileId));
  expect(phone.rejected).toEqual([]);
  for (const [id, fields] of ids) expect(desktop.rows.get(id)?.fields).toEqual(fields);
});
