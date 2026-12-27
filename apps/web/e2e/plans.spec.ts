import { expect, test, type Page } from '@playwright/test';
import { addExercise, edit, finish, reconnect, synced, twoDevices } from './helpers.ts';

const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

async function choose(page: Page, exercise: string, action: string) {
  await page.getByRole('button', { name: `Options for ${exercise}` }).click();
  await page.getByRole('button', { name: action }).click();
}

test('a plan is made and used offline', async ({ browser }) => {
  const { phone, desktop } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await phone.getByRole('link', { name: 'Plans' }).click();
  await expect(phone.getByText('No plans yet')).toBeVisible();
  await phone.context().setOffline(true);

  await phone.getByRole('button', { name: 'New plan' }).click();
  await edit(phone, 'Name', 'Push');
  await addExercise(phone, 'Bench press');
  await addExercise(phone, 'Lateral raise');
  await addExercise(phone, 'Triceps pushdown');
  const bench = card(phone, 'Bench press');
  await bench.getByRole('button', { name: 'One set more' }).click();
  await expect(bench.getByText('4 sets')).toBeVisible();
  await bench.getByLabel(/^Target/).fill('8–10 reps');
  await bench.getByRole('button', { name: /Planned values/ }).click();
  await phone.getByRole('dialog').getByLabel('Weight').fill('60');
  await phone.getByRole('dialog').getByLabel('Reps').fill('10');
  await phone.keyboard.press('Enter');
  await expect(bench.getByText('60 kg × 10')).toBeVisible();
  await choose(phone, 'Triceps pushdown', 'Superset with the exercise above');
  await expect(card(phone, 'Lateral raise').getByText('Superset')).toBeVisible();
  await choose(phone, 'Bench press', 'Move down');
  await expect(phone.getByRole('main').getByRole('heading')).toHaveText([
    'Lateral raise',
    'Bench press',
    'Triceps pushdown',
  ]);
  await choose(phone, 'Bench press', 'Move up');

  // Two taps start the workout with everything filled in.
  await phone.getByRole('link', { name: 'Diary' }).click();
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await phone.getByRole('dialog').getByRole('button', { name: /Push/ }).click();
  await expect(phone.getByLabel('Name', { exact: true })).toHaveValue('Push');
  await expect(bench.getByText('8–10 reps')).toBeVisible();
  await expect(bench.getByText('60 kg × 10')).toHaveCount(4);

  // Inside a superset there is no rest until its last exercise is done.
  const enter = async (name: string) => {
    await card(phone, name).getByRole('button', { name: 'Set 1 done' }).click();
    await phone.getByRole('dialog').getByLabel('Weight').fill('12.5');
    await phone.getByRole('dialog').getByLabel('Reps').fill('12');
    await phone.keyboard.press('Enter');
    // The other sets take over the values.
    await expect(card(phone, name).getByText('12.5 kg × 12')).toHaveCount(3);
  };
  await enter('Lateral raise');
  await expect(phone.getByRole('timer')).toBeHidden();
  await enter('Triceps pushdown');
  await expect(phone.getByRole('timer')).toBeVisible();
  await bench.getByRole('button', { name: 'Edit set 1' }).click();
  await phone.getByRole('dialog').getByLabel('Weight').fill('65');
  await phone.keyboard.press('Enter');
  await phone.getByRole('button', { name: 'Done', exact: true }).click();
  await finish(phone);

  // The next time suggests what was lifted, in the planned number of sets.
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await phone
    .getByRole('dialog')
    .getByRole('button', { name: /Push.*Last used/ })
    .click();
  await expect(bench.getByRole('button', { name: /Set \d done/ })).toHaveCount(4);
  await expect(bench.getByText('65 kg × 10', { exact: true })).toHaveCount(4);
  await finish(phone);

  await reconnect(phone);
  await desktop.reload();
  await desktop.getByRole('link', { name: 'Plans' }).click();
  await expect(desktop.getByText('Bench press, Lateral raise, Triceps pushdown')).toBeVisible();
});

test('a workout becomes a plan that can be copied and deleted', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await edit(phone, 'Name', 'Legs');
  await addExercise(phone, 'Squat');
  await phone.getByRole('button', { name: 'Set 1 done' }).click();
  await phone.getByRole('dialog').getByLabel('Weight').fill('100');
  await phone.getByRole('dialog').getByLabel('Reps').fill('5');
  await phone.keyboard.press('Enter');
  await expect(phone.getByText('100 kg × 5')).toBeVisible();
  await phone.getByRole('button', { name: 'Save as plan' }).click();

  const squat = card(phone, 'Squat');
  await expect(squat.getByText('1 set')).toBeVisible();
  await expect(squat.getByText('100 kg × 5')).toBeVisible();
  await choose(phone, 'Legs', 'Duplicate');
  await expect(phone.getByLabel('Name', { exact: true })).toHaveValue('Legs (copy)');
  await expect(squat.getByText('100 kg × 5')).toBeVisible();
  await choose(phone, 'Legs (copy)', 'Delete plan');
  await expect(phone.getByRole('main').getByRole('link', { name: /Legs/ })).toHaveCount(1);
  await phone.getByRole('button', { name: 'Undo' }).click();
  await expect(phone.getByRole('main').getByRole('link', { name: /Legs/ })).toHaveCount(2);
});
