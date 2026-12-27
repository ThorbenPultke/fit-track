import type { Prefill, SetFields, SetKind } from '@fit-track/contracts';

export type SetValues = Pick<SetFields, 'weight' | 'reps' | 'duration' | 'distance' | 'kcal'>;
export type SuggestedSet = SetValues & { kind: SetKind };

export const noValues: SetValues = {
  weight: null,
  reps: null,
  duration: null,
  distance: null,
  kcal: null,
};

export function valuesOf({ weight, reps, duration, distance, kcal }: SetValues): SetValues {
  return { weight, reps, duration, distance, kcal };
}

/**
 * The sets to suggest when an exercise starts. `last` are the completed sets of the latest
 * performance. The planned number of sets does not include warm-ups.
 */
export function suggestSets(
  last: SuggestedSet[],
  plan?: { prefill: Prefill; setCount: number; values: SetValues },
): SuggestedSet[] {
  const previous = last.map((set) => ({ ...valuesOf(set), kind: set.kind }));
  if (!plan) return previous.length > 0 ? previous : [{ ...noValues, kind: 'working' }];

  const planned: SuggestedSet = { ...plan.values, kind: 'working' };
  const counted = previous.filter((set) => set.kind !== 'warmup');
  if (plan.prefill === 'plan' || counted.length === 0) {
    return Array.from({ length: plan.setCount }, () => planned);
  }
  const warmups = previous.filter((set) => set.kind === 'warmup');
  const working = Array.from(
    { length: plan.setCount },
    (_, index) => counted[index] ?? counted.at(-1) ?? planned,
  );
  return [...warmups, ...working];
}
