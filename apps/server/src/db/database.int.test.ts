import { afterAll, beforeAll, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { openDatabase } from './database.ts';
import { serverMeta } from './schema.ts';

const database = openDatabase(loadConfig(process.env));

beforeAll(() => database.migrate());
afterAll(() => database.close());

it('creates exactly one server_meta row and keeps it when migrating again', async () => {
  const before = await database.db.select().from(serverMeta);
  await database.migrate();
  const after = await database.db.select().from(serverMeta);

  expect(before).toHaveLength(1);
  expect(after).toEqual(before);
});

it('answers a ping', async () => {
  await expect(database.ping()).resolves.toBeUndefined();
});
