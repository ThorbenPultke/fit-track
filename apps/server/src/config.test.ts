import { expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const database = { PGHOST: 'db', PGDATABASE: 'app', PGUSER: 'app', PGPASSWORD: 'secret' };

it('applies defaults', () => {
  expect(loadConfig(database)).toMatchObject({ PORT: 3000, PGPORT: 5432, APP_VERSION: 'dev' });
});

it('names the missing setting', () => {
  expect(() => loadConfig({ ...database, PGPASSWORD: undefined })).toThrow(/PGPASSWORD/);
});
