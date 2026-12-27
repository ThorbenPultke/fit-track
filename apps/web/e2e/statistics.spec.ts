import { expect, test, type Page } from '@playwright/test';
import { openImport, synced, twoDevices } from './helpers.ts';

/** Local time some days ago, as in an export. */
function daysAgo(days: number): string {
  const date = new Date(Date.now() - days * 86_400_000);
  return `${date.toLocaleDateString('sv')} 12:00:00`;
}

const tile = (page: Page, name: string) =>
  page.locator('dt', { hasText: name }).locator('xpath=following-sibling::dd[1]');

const record = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name: new RegExp(`^${name}`) });

test('statistics match hand-checked values, also offline', async ({ browser }) => {
  // 80 × 8 + 80 × 6 = 1,120 kg, 85 × 5 = 425 kg, 100 × 5 = 500 kg: 2,045 kg in 3 months.
  // Half a year ago 90 × 5 = 450 kg.
  const file = `Date,Workout Name,Workout Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds
${daysAgo(180)},Old,60m,Bench press,1,90,5,,
${daysAgo(9)},Push,60m,Bench press,W,40,10,,
${daysAgo(9)},Push,60m,Bench press,1,80,8,,
${daysAgo(9)},Push,60m,Bench press,2,80,6,,
${daysAgo(2)},Full,45m,Bench press,1,85,5,,
${daysAgo(2)},Full,45m,Squat,1,100,5,,
${daysAgo(1)},Run,30m,Running,1,,,5.2,1800
`;
  const { phone } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await openImport(phone, file);
  await phone.getByRole('button', { name: 'Import 4 workouts' }).click();
  await expect(phone.getByText('4 workouts imported')).toBeVisible();
  await phone.context().setOffline(true);

  await phone.getByRole('link', { name: 'Statistics' }).click();
  await expect(tile(phone, 'Workouts')).toContainText('3');
  await expect(tile(phone, 'Time')).toHaveText('2 h 15 min');
  await expect(tile(phone, 'Volume')).toHaveText('2,045 kg');
  await expect(tile(phone, 'Sets')).toHaveText('6');
  await phone.getByRole('button', { name: 'All', exact: true }).click();
  await expect(tile(phone, 'Volume')).toHaveText('2,495 kg');

  await phone.getByRole('button', { name: 'Volume', exact: true }).click();
  const chart = phone.getByRole('slider', { name: 'Volume' });
  await chart.focus();
  await chart.press('Home');
  await expect(chart).toHaveAttribute('aria-valuetext', /: 450 kg$/);

  await phone
    .getByRole('main')
    .getByRole('link', { name: /^Chest/ })
    .click();
  await expect(tile(phone, 'Sets')).toHaveText('5');
  await phone
    .getByRole('main')
    .getByRole('link', { name: /^Bench press/ })
    .click();
  // 90 × (1 + 5 / 30) = 105 kg
  await expect(record(phone, 'Estimated 1RM')).toContainText('105 kg');
  await expect(record(phone, 'Best set')).toContainText('90 kg × 5');
  await expect(record(phone, 'Reps')).toContainText('8 reps');
  await expect(record(phone, 'Volume per workout')).toContainText('1,120 kg');
  await expect(phone.getByRole('slider', { name: 'Estimated 1RM' })).toHaveAttribute(
    'aria-valuemax',
    '2',
  );

  await phone.getByRole('button', { name: 'Statistics' }).click();
  await phone
    .getByRole('main')
    .getByRole('link', { name: /^Running/ })
    .click();
  await expect(record(phone, 'Distance')).toContainText('5.2 km');
  await expect(record(phone, 'Time')).toContainText('30:00');
  await expect(phone.getByText('Estimated 1RM')).toBeHidden();
});
