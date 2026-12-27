import { expect, it } from 'vitest';
import { noValues, suggestSets, supersetLinks, type SuggestedSet } from './index.ts';

const set = (weight: number, kind: SuggestedSet['kind'] = 'working'): SuggestedSet => ({
  ...noValues,
  weight,
  reps: 5,
  kind,
});
const plan = {
  prefill: 'latest',
  setCount: 3,
  values: { ...noValues, weight: 7, reps: 10 },
} as const;
const weights = (sets: SuggestedSet[]) => sets.map((each) => each.weight);

it('repeats the last performance without a plan', () => {
  expect(suggestSets([set(1, 'warmup'), set(2)])).toEqual([set(1, 'warmup'), set(2)]);
  expect(suggestSets([])).toEqual([{ ...noValues, kind: 'working' }]);
});

it('fits the last performance to the planned number of sets', () => {
  expect(weights(suggestSets([set(1), set(2)], plan))).toEqual([1, 2, 2]);
  expect(weights(suggestSets([set(1), set(2), set(3), set(4)], plan))).toEqual([1, 2, 3]);
  expect(weights(suggestSets([set(9, 'warmup'), set(1)], plan))).toEqual([9, 1, 1, 1]);
});

it('uses the planned values when asked to, or when there is nothing else', () => {
  expect(weights(suggestSets([set(1)], { ...plan, prefill: 'plan' }))).toEqual([7, 7, 7]);
  expect(weights(suggestSets([], plan))).toEqual([7, 7, 7]);
  expect(weights(suggestSets([set(9, 'warmup')], plan))).toEqual([7, 7, 7]);
});

it('links only neighbours with the same superset', () => {
  const rows = ['a', 'a', null, 'a', undefined, undefined].map((supersetId) => ({
    fields: supersetId === undefined ? {} : { supersetId },
  }));
  const links = rows.map((_, index) => supersetLinks(rows, index));
  expect(links.map(({ previous, next }) => `${+previous}${+next}`)).toEqual([
    '01',
    '10',
    '00',
    '00',
    '00',
    '00',
  ]);
});
