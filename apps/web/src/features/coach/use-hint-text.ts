import { WEEKLY_SETS_GOAL, type Hint, type TrainingHistory } from '@fit-track/domain';
import { formatWeight } from '../../format.ts';
import { useI18n } from '../../i18n.ts';

/** What a hint suggests, and why. */
export function useHintText() {
  const { t, locale } = useI18n();
  const weight = (grams: number) => formatWeight(grams, locale);
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);

  return (hint: Hint, history: TrainingHistory): { title: string; text: string } => {
    const nameOf = (id: string) => history.exercises.get(id)?.name ?? t.unknownExercise;
    const load = (grams: number, exerciseId: string) => {
      const mode = history.exercises.get(exerciseId)?.loadMode;
      const sign = { bodyweight_plus: '+', assisted: '−', external: '', bodyweight: '' }[
        mode ?? 'external'
      ];
      return sign + weight(grams);
    };
    switch (hint.kind) {
      case 'break':
        return { title: t.hints.breakTitle, text: t.hints.break(hint.days, hint.percent) };
      case 'fatigue':
        return {
          title: t.hints.fatigueTitle,
          text: t.hints.fatigue(hint.exerciseIds.map(nameOf).join(', ')),
        };
      case 'focus':
        return {
          title: history.categories.get(hint.categoryId)?.name ?? t.noCategory,
          text: t.hints.focus(number(hint.setsPerWeek), WEEKLY_SETS_GOAL),
        };
      case 'reps':
        return {
          title: t.hints.tryReps(hint.nextReps),
          text: t.hints.reps(
            hint.reps,
            hint.weight === null ? null : load(hint.weight, hint.exerciseId),
          ),
        };
      case 'weight':
        return {
          title: t.hints.tryWeight(load(hint.nextWeight, hint.exerciseId)),
          text: t.hints.weight(load(hint.weight, hint.exerciseId)),
        };
      case 'plateau':
        return { title: t.hints.advice[hint.advice], text: t.hints.plateau };
      case 'record':
        return {
          title: t.hints.recordTitle,
          text: t.hints.record(hint.reps, load(hint.weight, hint.exerciseId), weight(hint.best)),
        };
    }
  };
}
