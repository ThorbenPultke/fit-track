import { expect, test, type Page } from '@playwright/test';
import { reconnect, synced, twoDevices } from './helpers.ts';

// Bench press 2 × 80 × 8 and 1 × 40 × 10 as warm-up, which does not count: 1,280 kg.
// Curls 12.5 × 10 + 12.5 × 8 = 225 kg, pull-ups without body weight 10 × 5 = 50 kg: 1,555 kg.
const file = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes
2026-01-05 18:00:00,Push,1h 10m,Bench press,W,40,10,0,0,
2026-01-05 18:00:00,Push,1h 10m,Bench press,1,80,8,0,0,
2026-01-05 18:00:00,Push,1h 10m,Bench press,2,80,8,0,0,good
2026-01-05 18:00:00,Push,1h 10m,My Curls,1,12.5,10,0,0,
2026-01-05 18:00:00,Push,1h 10m,My Curls,2,12.5,8,0,0,
2026-01-07 18:00:00,Pull,50m,Klimmzüge,1,10,5,0,0,
2026-01-07 18:00:00,Pull,50m,Klimmzüge,2,??,5,0,0,
2026-01-09 07:00:00,Run,30m,Running,1,0,0,5.2,1800,
`;

async function open(page: Page, content: string) {
  await page.getByRole('link', { name: 'Profile' }).click();
  await page.getByRole('link', { name: 'Import workouts' }).click();
  await page.getByLabel('Choose a CSV file').setInputFiles({
    name: 'export.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(content),
  });
}

const total = (page: Page, name: string) =>
  page.locator('dt', { hasText: name }).locator('xpath=following-sibling::dd[1]');

test('a file is imported once, even from two offline devices', async ({ browser }) => {
  const { phone, desktop } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await desktop.reload();
  await expect(synced(desktop)).toBeVisible();

  for (const page of [phone, desktop]) {
    await page.context().setOffline(true);
    await open(page, file);
    await expect(total(page, 'New workouts')).toHaveText('3');
    await expect(total(page, 'Sets')).toHaveText('7');
    await expect(total(page, 'Volume')).toHaveText('1,555 kg');
    // The German name finds the starter exercise.
    await expect(page.getByLabel('Klimmzüge').locator('option:checked')).toHaveText('Pull-up');
    await expect(page.getByLabel('My Curls').locator('option:checked')).toHaveText('New exercise');
    await expect(page.getByText('1 row is left out')).toBeVisible();
    await expect(page.getByText('30:00 · 5.2 km')).toBeVisible();
    await page.getByRole('button', { name: 'Import 3 workouts' }).click();
    await expect(page.getByText('3 workouts imported')).toBeVisible();
  }
  await reconnect(phone);
  await reconnect(desktop);
  await phone.getByRole('link', { name: 'Diary' }).click();
  await expect(phone.getByRole('main').getByRole('link', { name: /Push|Pull|Run/ })).toHaveCount(3);

  // A newer export only adds what is missing.
  await open(phone, `${file}2026-01-12 18:00:00,Push,1h,My Curls,1,15,10,0,0,\n`);
  await expect(phone.getByText('3 workouts are already here')).toBeVisible();
  await expect(phone.getByLabel('My Curls').locator('option:checked')).toHaveText('My Curls');
  await phone.getByRole('button', { name: 'Import 1 workout' }).click();
  await phone.getByRole('button', { name: 'Undo import' }).click();
  await expect(phone.getByText('Import undone')).toBeVisible();
  await phone.getByRole('link', { name: 'Diary' }).click();
  await expect(phone.getByRole('main').getByRole('link', { name: /Push|Pull|Run/ })).toHaveCount(3);
});

test('unknown columns can be assigned by hand', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await open(phone, 'Wann;Was;Kilo;Mal\n05/06/2026;Squat;100;5\n');
  await expect(phone.getByText('Nothing new to import')).toBeVisible();
  await phone.getByLabel('Date or start').selectOption('Wann');
  await phone.getByLabel('Exercise', { exact: true }).selectOption('Was');
  await phone.getByLabel('Weight', { exact: true }).selectOption('Kilo');
  await phone.getByLabel('Reps').selectOption('Mal');
  await expect(phone.getByText('The dates can be read in two ways')).toBeVisible();
  await phone.getByLabel('Date format').selectOption('Month/day/year');
  await expect(phone.getByText('100 kg × 5')).toBeVisible();
  await expect(phone.getByText(/^6 May 2026/).first()).toBeVisible();
});
