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

test('OneDrive is connected with a code and disconnected again', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  const off = {
    state: 'off',
    clientId: null,
    code: null,
    lastUpload: null,
    files: 0,
    failed: false,
  };
  const clientId = '12345678-90ab-4cde-8f01-234567890abc';
  let cloud: object = off;
  await phone.route('**/api/updates**', async (route) => {
    const url = route.request().url();
    if (url.endsWith('/cloud-connect')) {
      expect(route.request().postDataJSON()).toEqual({ clientId });
      const code = { userCode: 'ABCD1234', url: 'https://example.org/link', expiresAt: '' };
      cloud = { ...off, state: 'connecting', code };
    }
    if (url.endsWith('/cloud-disconnect')) cloud = off;
    await route.fulfill({ json: { ...available, latest: null, notes: [], action: 'none', cloud } });
  });
  await phone.getByRole('link', { name: 'Profile' }).click();
  await phone.getByRole('button', { name: 'Connect OneDrive' }).click();
  const connect = phone.getByRole('button', { name: 'Connect OneDrive' });
  await phone.getByLabel('Application ID from Microsoft').fill('wrong');
  await expect(connect).toBeDisabled();
  await phone.getByLabel('Application ID from Microsoft').fill(` ${clientId} `);
  await connect.click();
  await expect(phone.getByText('ABCD1234')).toBeVisible();
  await expect(phone.getByRole('link', { name: 'Open Microsoft' })).toHaveAttribute(
    'href',
    'https://example.org/link',
  );
  cloud = { ...off, state: 'connected', clientId, files: 3, lastUpload: '2026-12-27T20:00:00Z' };
  await expect(phone.getByText(/^3 backups · 27 Dec 2026/)).toBeVisible();
  await phone.getByRole('button', { name: 'Disconnect' }).click();
  await expect(connect).toBeVisible();
});
