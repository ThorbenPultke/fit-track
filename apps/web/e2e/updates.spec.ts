import { expect, test } from '@playwright/test';
import { synced, twoDevices } from './helpers.ts';

const available = {
  current: '1.0.0',
  latest: '1.1.0',
  notes: [{ version: '1.1.0', body: '### Features\n\n* add charts ([#1](https://example.org))' }],
  action: 'update',
  phase: null,
  last: null,
  checkFailed: false,
  backup: null,
  backupFailed: false,
};

test('a backup is made by hand', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await phone.getByRole('link', { name: 'Profile' }).click();
  await phone.getByRole('button', { name: 'Back up now' }).click();
  await expect(phone.getByText(/^Last backup/)).toBeVisible();
});

test('an update shows its notes, its progress and a failure', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  let answer: object = available;
  let serverIsDown = false;
  await phone.route('**/api/updates**', async (route) => {
    if (serverIsDown) return route.abort();
    if (route.request().method() === 'POST') answer = { ...available, phase: 'download' };
    await route.fulfill({ json: answer });
  });
  await phone.getByRole('link', { name: 'Profile' }).click();
  await phone.getByText('What is new').click();
  await expect(phone.getByText('• add charts')).toBeVisible();
  await phone.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(phone.getByText('Downloading the new version …')).toBeVisible();
  // The API is stopped for a moment during an update.
  serverIsDown = true;
  await phone.waitForTimeout(2500);
  await expect(phone.getByText('Downloading the new version …')).toBeVisible();
  answer = { ...available, last: { version: '1.1.0', result: 'rolled_back', at: '' } };
  serverIsDown = false;
  await expect(phone.getByRole('alert')).toContainText('running again with all your data');
});
