import { Check, Plus } from 'lucide-react';
import { useState } from 'react';
import { Sheet } from '../../components/Sheet.tsx';
import { Button } from '../../components/ui.tsx';
import { useI18n } from '../../i18n.ts';
import { ExerciseForm } from './ExerciseForm.tsx';
import { ExerciseList } from './ExerciseList.tsx';

/** Picks one or more exercises. They are added in the order they were tapped. */
export function ExercisePicker(props: {
  onAdd: (exerciseIds: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<string[]>([]);
  const [newName, setNewName] = useState<string | null>(null);

  return (
    <Sheet
      tall
      title={t.addExercise}
      onClose={props.onClose}
      footer={
        <Button
          className="min-h-14 w-full text-lg"
          disabled={picked.length === 0}
          onClick={() => props.onAdd(picked)}
        >
          {picked.length === 0 ? t.addExercise : t.addExercises(picked.length)}
        </Button>
      }
    >
      <ExerciseList
        action={(search) => (
          <Button variant="plain" className="mt-1 -ml-3" onClick={() => setNewName(search)}>
            <Plus aria-hidden className="mr-1 inline size-5" />
            {search ? t.createNamed(search) : t.newExercise}
          </Button>
        )}
        renderItem={({ id, fields }) => {
          const selected = picked.includes(id);
          return (
            <button
              type="button"
              aria-pressed={selected}
              onClick={() =>
                setPicked(selected ? picked.filter((other) => other !== id) : [...picked, id])
              }
              className="flex min-h-13 w-full items-center justify-between gap-3 px-4 text-left"
            >
              {fields.name}
              <span
                aria-hidden
                className={`grid size-6 shrink-0 place-items-center rounded-full ${selected ? 'bg-accent text-on-accent' : 'border-2 border-line'}`}
              >
                {selected && <Check className="size-4" strokeWidth={3} />}
              </span>
            </button>
          );
        }}
      />
      {newName !== null && (
        <ExerciseForm
          name={newName}
          onSaved={(id) => setPicked([...picked, id])}
          onClose={() => setNewName(null)}
        />
      )}
    </Sheet>
  );
}
