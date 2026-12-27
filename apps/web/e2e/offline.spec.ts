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
  await page
    .getByRole('main')
    .getByRole('link', { name: new RegExp(name) })
    .click();
}

async function edit(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByLabel(label, { exact: true }).blur();
}

async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible();
}

async function addExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const picker = page.getByRole('dialog', { name: 'Add exercise' });
  await picker.getByLabel('Search').fill(name);
  await picker.getByRole('button', { name, exact: true }).click();
  await picker.getByRole('button', { name: 'Add 1 exercise' }).click();
  await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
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
  await finish(phone);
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
  await finish(phone);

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
  await expect(phone.getByRole('main').getByRole('link', { name: /Oops/ })).toBeVisible();
  await expect(synced(phone)).toBeVisible();
  await desktop.reload();
  await expect(desktop.getByRole('main').getByRole('link', { name: /Oops/ })).toBeVisible();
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

test('a gym session is tracked offline and suggested the next time', async ({ browser }) => {
  const { phone, desktop } = await twoDevices(browser);
  // The starter exercises arrive after the first sync.
  await expect(synced(phone)).toBeVisible();
  await phone.context().setOffline(true);
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await edit(phone, 'Name', 'Push');
  await addExercise(phone, 'Bench press');

  const bench = phone.getByRole('region', { name: 'Bench press' });
  await bench.getByRole('button', { name: 'Edit set 1' }).click();
  const sheet = phone.getByRole('dialog', { name: /Bench press/ });
  await expect(sheet.getByLabel('Weight')).toBeFocused();
  for (const key of ['8', '2', '.', '5', 'Next', '8', 'Done'])
    await sheet.getByRole('button', { name: key, exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(bench.getByRole('button', { name: 'Set 1 done' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(bench.getByText('82.5 kg × 8')).toBeVisible();
  await expect(phone.getByRole('timer')).toHaveText(/Rest1:[23]\d/);

  // The next set starts with the same values and takes one tap.
  await bench.getByRole('button', { name: 'Add set' }).click();
  await bench.getByRole('button', { name: 'Set 2 done' }).click();
  await bench.getByRole('button', { name: 'Add set' }).click();
  // What is on the screen has been saved; a reload in the same instant could cut that off.
  await expect(bench.getByText('82.5 kg × 8')).toHaveCount(3);
  await phone.reload();
  await expect(phone.getByRole('timer')).toBeVisible();
  await expect(bench.getByText('82.5 kg × 8')).toHaveCount(3);

  await phone.getByRole('button', { name: 'Finish' }).click();
  await expect(phone.getByText('1 set is not confirmed.')).toBeVisible();
  await expect(phone.getByText('1,320 kg')).toBeVisible();
  await phone.getByRole('button', { name: 'Finish workout' }).click();
  await expect(phone.getByRole('main').getByText('2 sets · 1,320 kg')).toBeVisible();
  await expect(phone.getByRole('timer')).toBeHidden();

  // Repeating it takes one tap per set.
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await addExercise(phone, 'Bench press');
  await expect(bench.getByText(/Last time.*82.5 kg × 8, 82.5 kg × 8/)).toBeVisible();
  await expect(bench.getByRole('button', { name: /Set \d done/, pressed: false })).toHaveCount(2);
  await finish(phone);

  await reconnect(phone);
  await desktop.reload();
  await expect(desktop.getByText('2 sets · 1,320 kg')).toBeVisible();
  await desktop.getByRole('link', { name: 'Calendar' }).click();
  await expect(desktop.getByRole('button', { name: /2 workouts/, pressed: true })).toBeVisible();
  await expect(desktop.getByText('2 sets · 1,320 kg')).toBeVisible();
});

test('own exercises can be created while training', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await phone.getByRole('button', { name: 'Add exercise' }).click();
  await phone.getByLabel('Search').fill('Sled');
  await phone.getByRole('button', { name: 'Create “Sled”' }).click();
  const form = phone.getByRole('dialog', { name: 'New exercise' });
  await form.getByLabel('Category', { exact: true }).selectOption('New category…');
  await form.getByLabel('New category').fill('Strongman');
  await form.getByLabel('Records').selectOption('Weight and time');
  await form.getByLabel('Rest after a set').selectOption('No timer');
  await form.getByRole('button', { name: 'Save' }).click();
  await phone.getByRole('button', { name: 'Add 1 exercise' }).click();

  const sled = phone.getByRole('region', { name: 'Sled' });
  // A set without values opens the keypad instead of being confirmed.
  await sled.getByRole('button', { name: 'Set 1 done' }).click();
  const sheet = phone.getByRole('dialog', { name: /Sled/ });
  await sheet.getByLabel('Weight').fill('100');
  await phone.keyboard.press('Enter');
  await expect(sheet.getByLabel('Time')).toBeFocused();
  await phone.keyboard.type('130');
  await phone.keyboard.press('Enter');
  await expect(sled.getByText('100 kg · 1:30')).toBeVisible();
  await expect(phone.getByRole('timer')).toBeHidden();

  // Removing the exercise can be undone.
  await sled.getByRole('button', { name: 'Options for Sled' }).click();
  await phone.getByRole('button', { name: 'Remove from workout' }).click();
  await expect(sled).toBeHidden();
  await phone.getByRole('button', { name: 'Undo' }).click();
  await expect(sled.getByText('100 kg · 1:30')).toBeVisible();
});
