import { setKinds, type ExerciseFields, type SetFields } from '@fit-track/contracts';
import { Sheet } from '../../components/Sheet.tsx';
import { Button, useDraft } from '../../components/ui.tsx';
import type { SetRow } from '../../data/workouts.ts';
import { useI18n } from '../../i18n.ts';
import { ValueKeypad } from './ValueKeypad.tsx';

/** Edits one set with a large keypad. Values are saved while typing. */
export function SetSheet(props: {
  title: string;
  set: SetRow;
  exercise: Pick<ExerciseFields, 'metrics' | 'loadMode'>;
  onSave: (fields: Partial<SetFields>) => void;
  onDone: (fields: Partial<SetFields>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { title, exercise, onSave, onDone, onDelete, onClose } = props;
  const { t } = useI18n();
  const { fields } = props.set;
  const note = useDraft(fields.note, (value) => onSave({ note: value }));

  return (
    <Sheet title={title} onClose={onClose}>
      <ValueKeypad fields={fields} recorded={exercise.metrics} onSave={onSave} onDone={onDone} />
      <div
        role="radiogroup"
        aria-label={t.setKind}
        className="mt-4 flex rounded-2xl bg-surface p-1"
      >
        {setKinds.map((kind) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={fields.kind === kind}
            onClick={() => onSave({ kind })}
            className="min-h-11 flex-1 rounded-xl text-sm font-medium aria-checked:bg-accent aria-checked:text-on-accent"
          >
            {t.kinds[kind]}
          </button>
        ))}
      </div>
      <input
        aria-label={t.setNote}
        placeholder={t.setNote}
        maxLength={1000}
        className="mt-3 min-h-12 w-full rounded-2xl bg-surface px-4 placeholder:text-muted"
        {...note}
      />
      <Button variant="danger" className="mt-2 w-full" onClick={onDelete}>
        {t.deleteSet}
      </Button>
    </Sheet>
  );
}
