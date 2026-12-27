import { expect, it } from 'vitest';
import { fromLocalInput, toLocalInput } from './local-time.ts';

it('keeps the local time when converting back and forth', () => {
  expect(toLocalInput(fromLocalInput('2026-07-01T18:30') ?? '')).toBe('2026-07-01T18:30');
});

it('ignores empty and half-typed dates', () => {
  expect(fromLocalInput('')).toBeNull();
  expect(fromLocalInput('0002-01-01T10:00')).toBeNull();
});
