import { expect, test } from '@playwright/test';
import { openImport, synced, twoDevices } from './helpers.ts';

const file = `Date,Workout Name,Exercise Name,Weight,Reps
2026-02-02 18:00:00,Push,Bench press,80,5
2026-02-09 18:00:00,Push,Bench press,85,5
2026-02-16 18:00:00,Push,Bench press,100,5
`;

test.use({ timezoneId: 'Pacific/Auckland' });

test('the recap appears from 12 December to 1 January', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await openImport(phone, file);
  await phone.getByRole('button', { name: 'Import 3 workouts' }).click();
  await expect(phone.getByText('3 workouts imported')).toBeVisible();

  // Local dates in New Zealand, 13 hours ahead of UTC.
  const banner = phone.getByRole('link', { name: /Your 2026/ });
  for (const [time, visible] of [
    ['2026-12-11T23:58:00+13:00', false],
    ['2026-12-12T00:01:00+13:00', true],
    ['2027-01-01T23:58:00+13:00', true],
    ['2027-01-02T00:01:00+13:00', false],
  ] as const) {
    await phone.clock.setFixedTime(new Date(time));
    await phone.goto('/');
    await expect(phone.getByRole('main').getByRole('link', { name: /Push/ })).toHaveCount(3);
    await expect(banner).toBeVisible({ visible });
  }

  await phone.clock.setFixedTime(new Date('2026-12-20T12:00:00+13:00'));
  await phone.goto('/');
  await banner.click();
  const story = phone.getByRole('dialog', { name: 'Your 2026' });
  const next = story.getByRole('button', { name: 'Next' });
  await next.click();
  await expect(story.getByText('So often you trained')).toBeVisible();
  await next.click();
  // (80 + 85 + 100) × 5
  await expect(story.getByText('1,325 kg')).toBeVisible();
  await next.click();
  await expect(story.getByText('3 days')).toBeVisible();
  await next.click();
  await expect(story.getByText('Bench press')).toBeVisible();
  await next.click();
  await expect(story.getByText('+25 %')).toBeVisible();
  await next.click();
  await expect(story.getByText('3 weeks')).toBeVisible();
  await phone.keyboard.press('ArrowRight');
  await expect(next).toBeHidden();
  const download = phone.waitForEvent('download');
  await story.getByRole('button', { name: 'Share as image' }).click();
  expect((await download).suggestedFilename()).toBe('fit-track-2026.png');
  await phone.keyboard.press('Escape');
  await expect(phone.getByRole('heading', { name: 'Diary' })).toBeVisible();
});

test('settings show the recap early and hide the Coach', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await openImport(phone, file);
  await phone.getByRole('button', { name: 'Import 3 workouts' }).click();
  await expect(phone.getByText('3 workouts imported')).toBeVisible();
  await phone.clock.setFixedTime(new Date('2026-07-01T12:00:00+12:00'));
  await phone.goto('/profile');
  await phone.getByLabel(/^Preview the yearly recap/).check();
  await phone.getByLabel('Show the Coach tab').uncheck();
  await expect(phone.getByRole('link', { name: 'Coach' })).toBeHidden();
  await phone.reload();
  await expect(phone.getByRole('link', { name: 'Profile' })).toBeVisible();
  await expect(phone.getByRole('link', { name: 'Coach' })).toBeHidden();
  await phone.getByRole('link', { name: 'Diary' }).click();
  await expect(phone.getByRole('link', { name: /Your 2026/ })).toBeVisible();
});
