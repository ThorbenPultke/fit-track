import { devices, expect, type Browser, type Page } from '@playwright/test';

export const phoneScreen = { viewport: devices['iPhone 15'].viewport, hasTouch: true };

export async function openDevice(browser: Browser, options = {}): Promise<Page> {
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
export async function twoDevices(browser: Browser) {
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

export const status = (page: Page, text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });
export const synced = (page: Page) => status(page, 'Everything is synced');

export async function openWorkout(page: Page, name: string) {
  await page
    .getByRole('main')
    .getByRole('link', { name: new RegExp(name) })
    .click();
}

export async function edit(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByLabel(label, { exact: true }).blur();
}

export async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
}

export async function addExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const picker = page.getByRole('dialog', { name: 'Add exercise' });
  await picker.getByLabel('Search').fill(name);
  await picker.getByRole('button', { name, exact: true }).click();
  await picker.getByRole('button', { name: 'Add 1 exercise' }).click();
  await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
}

export async function reconnect(page: Page) {
  await page.context().setOffline(false);
  await page.goto('/');
  await expect(synced(page)).toBeVisible();
}

export async function openImport(page: Page, content: string) {
  await page.getByRole('link', { name: 'Profile' }).click();
  await page.getByRole('link', { name: 'Import workouts' }).click();
  await page.getByLabel('Choose a CSV file').setInputFiles({
    name: 'export.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(content),
  });
}
