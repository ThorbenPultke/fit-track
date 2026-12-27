import { useNavigate } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Sheet } from '../../components/Sheet.tsx';
import { useToast } from '../../components/toast.tsx';
import { Button, Card, Page, useDraft } from '../../components/ui.tsx';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { ExerciseForm } from './ExerciseForm.tsx';
import { ExerciseList } from './ExerciseList.tsx';
import { useExercises, type CategoryRow, type ExerciseRow } from './use-exercises.ts';

export function ExercisesPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const remove = useRemove();
  const [edited, setEdited] = useState<ExerciseRow | 'new' | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const close = () => setEdited(null);

  return (
    <Page
      title={t.exercises}
      actions={
        <button
          type="button"
          aria-label={t.newExercise}
          onClick={() => setEdited('new')}
          className="grid size-12 place-items-center rounded-full bg-accent text-on-accent"
        >
          <Plus aria-hidden className="size-6" />
        </button>
      }
    >
      <div className="flex justify-between pb-2">
        <Button variant="plain" className="-ml-4" onClick={() => void navigate({ to: '/profile' })}>
          <ChevronLeft aria-hidden className="inline size-5" />
          {t.profile}
        </Button>
        <Button variant="plain" className="-mr-4" onClick={() => setShowCategories(true)}>
          {t.categories}
        </Button>
      </div>
      <ExerciseList
        action={() => null}
        renderItem={(exercise) => (
          <button
            type="button"
            onClick={() => setEdited(exercise)}
            className="flex min-h-13 w-full items-center justify-between px-4 text-left"
          >
            {exercise.fields.name}
            <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
          </button>
        )}
      />
      {edited === 'new' && <ExerciseForm onClose={close} />}
      {edited && edited !== 'new' && (
        <ExerciseForm
          exercise={edited}
          onClose={close}
          onDelete={() => {
            close();
            remove('exercises', edited.id, t.exerciseDeleted);
          }}
        />
      )}
      {showCategories && <CategorySheet onClose={() => setShowCategories(false)} />}
    </Page>
  );
}

function useRemove() {
  const { t } = useI18n();
  const { store } = useSession();
  const showToast = useToast();
  return (table: 'exercises' | 'categories', id: string, message: string) => {
    void store.update(table, id, { deletedAt: new Date().toISOString() });
    showToast({
      message,
      action: { label: t.undo, run: () => void store.update(table, id, { deletedAt: null }) },
    });
  };
}

function CategorySheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { store } = useSession();
  const remove = useRemove();
  const categories = useExercises()?.categories ?? [];
  const [name, setName] = useState('');

  function create(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (name.trim() === '') return;
    void store.create('categories', { name: name.trim(), deletedAt: null });
    setName('');
  }

  return (
    <Sheet title={t.categories} onClose={onClose}>
      <Card className="divide-y divide-line">
        {categories.map((category) => (
          <CategoryItem
            key={category.id}
            category={category}
            onDelete={() => {
              // The undo message would be hidden behind the sheet.
              onClose();
              remove('categories', category.id, t.categoryDeleted);
            }}
          />
        ))}
        <form onSubmit={create} className="flex items-center gap-2 p-1 pl-4">
          <input
            aria-label={t.newCategory}
            placeholder={t.newCategory}
            maxLength={60}
            className="min-h-12 min-w-0 flex-1 bg-transparent placeholder:text-muted"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" disabled={name.trim() === ''}>
            {t.create}
          </Button>
        </form>
      </Card>
    </Sheet>
  );
}

function CategoryItem({ category, onDelete }: { category: CategoryRow; onDelete: () => void }) {
  const { t } = useI18n();
  const { store } = useSession();
  const name = useDraft(category.fields.name, (value) => {
    if (value.trim()) void store.update('categories', category.id, { name: value.trim() });
  });
  return (
    <div className="flex items-center pl-4">
      <input
        aria-label={category.fields.name}
        maxLength={60}
        className="min-h-13 min-w-0 flex-1 bg-transparent"
        {...name}
      />
      <button
        type="button"
        aria-label={t.deleteCategory(category.fields.name)}
        onClick={onDelete}
        className="grid size-13 place-items-center text-danger"
      >
        <Trash2 aria-hidden className="size-5" />
      </button>
    </div>
  );
}
