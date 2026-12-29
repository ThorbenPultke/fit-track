import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { addExercise, finish, openImport, synced, twoDevices } from './helpers.ts';

/** Always the same sets, with 4 of the 5 workouts in the last 4 weeks. */
function trainingFile() {
  const rows = [35, 21, 14, 7, 1].map((days) => {
    const day = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    return `${day} 18:00:00,Push,Bench press,60,8\n${day} 18:00:00,Push,Bench press,60,8`;
  });
  return `Date,Workout Name,Exercise Name,Weight,Reps\n${rows.join('\n')}\n`;
}

async function importTraining(page: Page) {
  await openImport(page, trainingFile());
  await page.getByRole('button', { name: 'Import 5 workouts' }).click();
  await expect(page.getByText('5 workouts imported')).toBeVisible();
}

/** Connects an agent in the app and returns a function that calls its tools. */
async function connectAgent(page: Page, request: APIRequestContext) {
  await page.getByRole('link', { name: 'Coach' }).click();
  await page.getByRole('link', { name: /AI agents/ }).click();
  await page.getByLabel('Name of the agent').fill('My assistant');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const token = await page.getByLabel('Token', { exact: true }).innerText();
  const url = await page.getByLabel(/^Address/).innerText();
  await expect(page.getByLabel('Configuration', { exact: true })).toContainText(token);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText(token)).toBeHidden();

  return async (name: string, args: object = {}) => {
    const response = await request.post(url, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json, text/event-stream',
      },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    });
    if (!response.ok()) return { status: response.status() };
    const text = await response.text();
    const { result } = JSON.parse(text.replace(/^[\s\S]*?data: /, '')) as {
      result: { structuredContent: Record<string, never> };
    };
    return result.structuredContent;
  };
}

test('hints appear in the Coach tab and during a workout', async ({ browser }) => {
  const { phone } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await importTraining(phone);
  await phone.getByRole('link', { name: 'Coach' }).click();
  await expect(phone.getByRole('link', { name: /Bench press.*Try 9 reps/ })).toBeVisible();
  await expect(phone.getByText(/^2 sets · 1 day$/)).toBeVisible();

  await phone.getByRole('button', { name: 'Show all categories' }).click();
  await phone.getByRole('button', { name: 'Focus on Legs' }).click();
  await expect(phone.getByText('0 sets per week, although it is in focus.')).toBeVisible();

  await phone.getByRole('link', { name: 'Diary' }).click();
  await phone.getByRole('button', { name: 'Start workout' }).click();
  await addExercise(phone, 'Bench press');
  const card = phone.getByRole('region', { name: 'Bench press' });
  await expect(card.getByText('Try 9 reps')).toBeVisible();
  await finish(phone);

  await phone.getByRole('link', { name: 'Coach' }).click();
  await phone.getByRole('button', { name: 'Hide hints for Bench press' }).click();
  await expect(phone.getByText('Try 9 reps')).toBeHidden();
  await phone.getByRole('button', { name: 'Undo' }).click();
  await expect(phone.getByText('Try 9 reps')).toBeVisible();

  await phone.getByRole('link', { name: 'Profile' }).click();
  await phone.getByLabel(/^Show hints/).uncheck();
  await phone.getByRole('link', { name: 'Coach' }).click();
  await expect(phone.getByRole('link', { name: /AI agents/ })).toBeVisible();
  await expect(phone.getByText('Try 9 reps')).toBeHidden();
});

test('an agent reads the training and its suggestions are decided in the app', async ({
  browser,
  request,
}) => {
  const { phone, desktop } = await twoDevices(browser);
  await expect(synced(phone)).toBeVisible();
  await importTraining(phone);
  await phone.getByRole('link', { name: 'Diary' }).click();
  await expect(synced(phone)).toBeVisible();
  const call = await connectAgent(phone, request);

  expect(await call('get_insights')).toMatchObject({
    hints: [{ kind: 'reps', exercise: 'Bench press' }],
  });
  const { exercises } = (await call('find_exercises', { search: 'bench press' })) as unknown as {
    exercises: { exerciseId: string; name: string }[];
  };
  const bench = exercises.find(({ name }) => name === 'Bench press');
  await call('suggest_exercise_changes', {
    title: 'Tidy up',
    reason: 'Pressing gets its own place.',
    create: [
      { name: 'Landmine press', category: 'Pressing', type: 'weight_reps' },
      { name: 'Wall sit', category: 'Legs', type: 'hold' },
    ],
    change: [{ exerciseId: bench?.exerciseId, category: 'Pressing' }],
  });
  await call('suggest_plan', {
    name: 'Short push day',
    reason: 'Fits into half an hour.',
    exercises: [{ exerciseId: bench?.exerciseId, sets: 3, target: '8–10 reps' }],
  });

  await phone.getByRole('link', { name: 'Coach' }).click();
  const tidy = phone.getByRole('article', { name: 'Tidy up' });
  await expect(tidy).toBeVisible();
  await expect(phone.getByLabel('2 suggestions')).toBeVisible();
  await expect(tidy.getByText('Chest → Pressing (new)')).toBeVisible();
  await tidy.getByRole('checkbox', { name: /Wall sit/ }).uncheck();
  await tidy.getByRole('button', { name: 'Accept 2 changes' }).click();
  await expect(tidy).toBeHidden();

  // The other device decides about the plan.
  await desktop.getByRole('link', { name: 'Coach' }).click();
  const plan = desktop.getByRole('article', { name: 'Short push day' });
  await expect(plan.getByText('3 sets · 8–10 reps')).toBeVisible();
  await expect(desktop.getByRole('article', { name: 'Tidy up' })).toBeHidden();
  await plan.getByRole('button', { name: 'Accept' }).click();
  await desktop.getByRole('link', { name: 'Plans' }).click();
  await expect(desktop.getByText('Short push day')).toBeVisible();
  await expect(synced(desktop)).toBeVisible();

  await desktop.goto('/exercises');
  await desktop.getByLabel('Search').fill('press');
  await expect(desktop.getByText('Landmine press')).toBeVisible();
  await desktop.getByLabel('Search').fill('Wall sit');
  await expect(desktop.getByRole('button', { name: 'Wall sit' })).toBeHidden();

  await call('suggest_plan', {
    name: 'Another plan',
    reason: 'More.',
    exercises: [{ exerciseId: bench?.exerciseId, sets: 5 }],
  });
  await phone.goto('/coach');
  const other = phone.getByRole('article', { name: 'Another plan' });
  await other.getByRole('button', { name: 'Reject' }).click();
  await phone.getByLabel('Why? (optional)').fill('Too long');
  await phone.getByRole('dialog').getByRole('button', { name: 'Reject' }).click();
  await expect(other).toBeHidden();
  await expect
    .poll(async () => JSON.stringify(await call('list_suggestions')))
    .toContain('Too long');

  await phone.getByRole('link', { name: /AI agents/ }).click();
  await phone.getByRole('button', { name: 'Remove My assistant' }).click();
  await expect(phone.getByRole('button', { name: 'Remove My assistant' })).toBeHidden();
  expect(await call('get_overview')).toEqual({ status: 401 });
});
