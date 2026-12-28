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

const off = {
  provider: null,
  state: 'off',
  clientId: null,
  code: null,
  lastUpload: null,
  files: 0,
  failed: false,
};
const services = [
  {
    provider: 'onedrive',
    name: 'OneDrive',
    company: 'Microsoft',
    clientId: '12345678-90ab-4cde-8f01-234567890abc',
  },
  {
    provider: 'google',
    name: 'Google Drive',
    company: 'Google',
    clientId: '123-abc.apps.googleusercontent.com',
    clientSecret: 'GOCSPX-abc_def-123',
  },
];

for (const { name, company, ...connection } of services) {
  test(`${name} is connected with a code and disconnected again`, async ({ browser }) => {
    const { phone } = await twoDevices(browser);
    await expect(synced(phone)).toBeVisible();
    const { provider, clientId, clientSecret } = connection;
    let sent: unknown;
    let cloud: object = off;
    await phone.route('**/api/updates**', async (route) => {
      const url = route.request().url();
      if (url.endsWith('/cloud-connect')) {
        sent = route.request().postDataJSON();
        const code = { userCode: 'ABCD1234', url: 'https://example.org/link', expiresAt: '' };
        cloud = { ...off, provider, state: 'connecting', code };
      }
      if (url.endsWith('/cloud-disconnect')) cloud = off;
      const json = { ...available, latest: null, notes: [], action: 'none', cloud };
      await route.fulfill({ json });
    });
    await phone.getByRole('link', { name: 'Profile' }).click();
    await phone.getByRole('button', { name, exact: true }).click();
    const connect = phone.getByRole('button', { name: `Connect ${name}` });
    const id = phone.getByLabel(`ID from ${company}`);
    const secret = phone.getByLabel('Client secret from Google');
    await id.fill('wrong');
    if (clientSecret) await secret.fill(clientSecret);
    await expect(connect).toBeDisabled();
    await id.fill(` ${clientId} `);
    if (clientSecret) {
      await secret.fill('');
      await expect(connect).toBeDisabled();
      await secret.fill(clientSecret);
    }
    await connect.click();
    await expect(phone.getByText('ABCD1234')).toBeVisible();
    expect(sent).toEqual(connection);
    await expect(phone.getByRole('link', { name: `Open ${company}` })).toHaveAttribute(
      'href',
      'https://example.org/link',
    );
    const connected = { ...off, provider, clientId, files: 3 };
    cloud = { ...connected, state: 'connected', lastUpload: '2026-12-27T20:00:00Z' };
    await expect(phone.getByText(/^3 backups · 27 Dec 2026/)).toBeVisible();

    // Signing in again needs no secret, as the server still has it.
    cloud = { ...connected, state: 'expired' };
    await phone.getByRole('button', { name: 'Back up now' }).click();
    await expect(phone.getByRole('alert')).toContainText(`${company} no longer accepts`);
    await expect(id).toHaveValue(clientId);
    await expect(connect).toBeEnabled();
    await phone.getByRole('button', { name: 'Disconnect' }).click();
    await expect(phone.getByRole('button', { name, exact: true })).toBeVisible();
  });
}
