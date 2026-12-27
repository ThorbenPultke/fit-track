import type { ExerciseFields } from '@fit-track/contracts';

type Tracking = Pick<ExerciseFields, 'metrics' | 'loadMode'>;

/** The combinations the exercise editor offers, so that nobody has to understand the parts. */
export const presets = {
  weight_reps: { metrics: ['weight', 'reps'], loadMode: 'external' },
  bodyweight_reps: { metrics: ['reps'], loadMode: 'bodyweight' },
  bodyweight_plus_reps: { metrics: ['weight', 'reps'], loadMode: 'bodyweight_plus' },
  assisted_reps: { metrics: ['weight', 'reps'], loadMode: 'assisted' },
  hold: { metrics: ['duration'], loadMode: 'bodyweight' },
  weight_hold: { metrics: ['weight', 'duration'], loadMode: 'external' },
  cardio: { metrics: ['duration', 'distance', 'kcal'], loadMode: 'external' },
} as const satisfies Record<string, { metrics: readonly string[]; loadMode: string }>;

export type Preset = keyof typeof presets;

export const presetNames = Object.keys(presets) as Preset[];

export function trackingOf(preset: Preset): Tracking {
  const { metrics, loadMode } = presets[preset];
  return { metrics: [...metrics], loadMode };
}

export function presetOf(tracking: Tracking): Preset | null {
  const recorded = [...tracking.metrics].sort().join();
  return (
    presetNames.find(
      (name) =>
        presets[name].loadMode === tracking.loadMode &&
        [...presets[name].metrics].sort().join() === recorded,
    ) ?? null
  );
}
