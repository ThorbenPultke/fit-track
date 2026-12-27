import { expect, it } from 'vitest';
import { healthSchema } from './system.ts';

it('rejects an unknown health status', () => {
  const result = healthSchema.safeParse({ status: 'fine', database: 'up', version: '1.0.0' });
  expect(result.success).toBe(false);
});
