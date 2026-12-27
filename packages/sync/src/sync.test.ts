import { expect, it } from 'vitest';
import { clockSchema } from '@fit-track/contracts';
import { nextClock } from './clock.ts';
import { mergeFields } from './merge.ts';

const node = 'aaaaaaaa';

it('keeps clocks increasing when the device time jumps back', () => {
  const first = nextClock(null, 2000, node);
  const second = nextClock(first, 1000, node);
  expect(second > first).toBe(true);
});

it('moves on to the next millisecond when the counter is full', () => {
  const full = `000000000002000-ffff-${node}`;
  const next = nextClock(full, 1000, node);
  expect(next > full).toBe(true);
  expect(clockSchema.safeParse(next).success).toBe(true);
});

it('merges edits to different fields of the same row', () => {
  const base = { fields: { note: '', endedAt: null }, clocks: { note: '1', endedAt: '1' } };
  const phone = { fields: { endedAt: 'done' }, clocks: { endedAt: '2' } };
  const desktop = { fields: { note: 'good' }, clocks: { note: '3' } };

  const oneWay = mergeFields(mergeFields(base, phone), desktop);
  const otherWay = mergeFields(mergeFields(base, desktop), phone);
  expect(oneWay.fields).toEqual({ note: 'good', endedAt: 'done' });
  expect(otherWay.fields).toEqual(oneWay.fields);
});

it('ignores an older or repeated change', () => {
  const current = { fields: { note: 'new' }, clocks: { note: '5' } };
  expect(mergeFields(current, { fields: { note: 'old' }, clocks: { note: '4' } }).changed).toBe(
    false,
  );
  expect(mergeFields(current, current).changed).toBe(false);
});
