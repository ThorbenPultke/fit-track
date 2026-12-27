import { devices, expect, test, type Browser, type Page } from '@playwright/test';

const phoneScreen = { viewport: devices['iPhone 15'].viewport, hasTouch: true };

async function openDevice(browser: Browser, options = {}): Promise<Page> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto('/');
  // From here on, the app can open without the server.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  return page;
}

/** Opens a new profile on a phone and on a desktop. */
async function twoDevices(browser: Browser) {
  const name = `Test ${crypto.randomUUID()}`;
  const phone = await openDevice(browser, phoneScreen);
  await phone.getByLabel('New profile').fill(name);
  await phone.getByRole('button', { name: 'Create' }).click();
  await expect(phone.getByRole('heading', { name: 'Diary' })).toBeVisible();
  const desktop = await openDevice(browser);
  await desktop.getByRole('button', { name }).click();
  await expect(desktop.getByText('No workouts yet')).toBeVisible();
  return { phone, desktop };
}

const status = (page: Page, text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });
const synced = (page: Page) => status(page, 'Everything is synced');

async function openWorkout(page: Page, name: string) {
  await page.getByRole('link', { name: new RegExp(name) }).click();
}

async function edit(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByLabel(label, { exact: true }).blur();
}

async function reconnect(page: Page) {
  await page.context().setOffline(false);
  await page.goto('/');
  await expect(synced(page)).toBeVisible();
}

test('a workout recorded in flight mode reaches the desktop after reconnecting', async ({
  browser,
}) => {
  const { phone, desktop } = await twoDevices(browser);

  await phone.context().setOffline(true);
  await phone.reload();
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await edit(phone, 'Name', 'Flight mode');
  await edit(phone, 'Notes', 'Recorded offline');
  await phone.getByRole('button', { name: 'Finish' }).click();
  await expect(status(phone, /Server not reachable · \d+ changes waiting/)).toBeVisible();

  await phone.reload();
  await expect(phone.getByText('Recorded offline')).toBeVisible();
  await expect(desktop.getByText('Flight mode')).toBeHidden();

  await reconnect(phone);
  await desktop.reload();
  await expect(desktop.getByText('Flight mode')).toBeVisible();
  await expect(desktop.getByText('Recorded offline')).toBeVisible();
});

test('edits made on two offline devices are combined', async ({ browser }) => {
  const { phone, desktop } = await twoDevices(browser);
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await edit(phone, 'Name', 'Shared');
  await phone.getByRole('button', { name: 'Back' }).click();
  await expect(synced(phone)).toBeVisible();
  await desktop.reload();
  await openWorkout(desktop, 'Shared');

  await phone.context().setOffline(true);
  await desktop.context().setOffline(true);
  await edit(desktop, 'Notes', 'From the desktop');
  await openWorkout(phone, 'Shared');
  await phone.getByRole('button', { name: 'Finish' }).click();

  await reconnect(phone);
  await reconnect(desktop);
  await phone.reload();
  for (const page of [phone, desktop]) {
    await expect(page.getByText('From the desktop')).toBeVisible();
    await expect(page.getByText('In progress')).toBeHidden();
  }
});

test('the app only says synced after it has reached the server', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await phone.route('**/sync', async (route) => {
    await held;
    await route.continue();
  });
  await phone.reload();
  await expect(status(phone, 'Syncing')).toBeVisible();
  await expect(synced(phone)).toBeHidden();
  release();
  await expect(synced(phone)).toBeVisible();
});

test('a deleted workout can be restored', async ({ browser }) => {
  const { phone, desktop } = await twoDevices(browser);
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await edit(phone, 'Name', 'Oops');
  await phone.getByRole('button', { name: 'Delete workout' }).click();
  await expect(phone.getByText('No workouts yet')).toBeVisible();
  await phone.getByRole('button', { name: 'Undo' }).click();
  await expect(phone.getByText('Oops')).toBeVisible();
  await expect(synced(phone)).toBeVisible();
  await desktop.reload();
  await expect(desktop.getByText('Oops')).toBeVisible();
});

test('typing is saved without leaving the field', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await phone.getByLabel('Notes').fill('Last words');
  await phone.waitForTimeout(800);
  await phone.reload();
  await expect(phone.getByLabel('Notes')).toHaveValue('Last words');
});

test('the app speaks German on a German device', async ({ browser }) => {
  const page = await openDevice(browser, { ...phoneScreen, locale: 'de-DE' });
  await expect(page.getByRole('heading', { name: 'Wer trainiert?' })).toBeVisible();
});
