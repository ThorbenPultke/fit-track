import { expect, test } from '@playwright/test';
import { status, synced, twoDevices } from './helpers.ts';

test('a profile is deleted, also from a device that was offline', async ({ browser }) => {
  const { phone, desktop } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await expect(synced(desktop)).toBeVisible();
  await phone.getByRole('link', { name: 'Profile' }).click();
  const name = await phone.getByLabel('Name', { exact: true }).inputValue();
  const databases = (page: typeof phone) =>
    page.evaluate(async () => (await indexedDB.databases()).map((database) => database.name));
  expect(await databases(phone)).toHaveLength(1);

  // Nothing happens without the server or when the dialog is closed.
  const confirm = phone.getByRole('dialog', { name: `Delete “${name}”?` });
  await phone.getByRole('button', { name: 'Delete profile' }).click();
  await expect(confirm).toContainText('0 workouts');
  await phone.context().setOffline(true);
  await confirm.getByRole('button', { name: 'Delete for good' }).click();
  await expect(confirm.getByRole('alert')).toBeVisible();
  await phone.context().setOffline(false);
  await confirm.getByRole('button', { name: 'Close' }).click();
  await expect(confirm).toBeHidden();

  await desktop.context().setOffline(true);
  await phone.getByRole('button', { name: 'Delete profile' }).click();
  await confirm.getByRole('button', { name: 'Delete for good' }).click();
  await expect(phone.getByLabel('New profile')).toBeVisible();
  await expect(phone.getByRole('button', { name })).toHaveCount(0);
  await expect.poll(() => databases(phone)).toEqual([]);

  await desktop.context().setOffline(false);
  await desktop.goto('/profile');
  await expect(status(desktop, 'This profile was deleted on another device').first()).toBeVisible();
  await expect(desktop.getByLabel('Name', { exact: true })).toHaveCount(0);
  await desktop.getByRole('button', { name: 'Remove from this device' }).click();
  await desktop
    .getByRole('dialog')
    .getByRole('button', { name: 'Remove from this device' })
    .click();
  await expect(desktop.getByLabel('New profile')).toBeVisible();
  await expect(desktop.getByRole('button', { name })).toHaveCount(0);
  await expect.poll(() => databases(desktop)).toEqual([]);
});
