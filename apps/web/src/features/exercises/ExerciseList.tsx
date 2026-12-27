import { useState, type ReactNode } from 'react';
import { Card, SectionTitle } from '../../components/ui.tsx';
import { useI18n } from '../../i18n.ts';
import { matches, useExercises, type ExerciseRow } from './use-exercises.ts';

/** Searchable list, grouped by category. */
export function ExerciseList(props: {
  renderItem: (exercise: ExerciseRow) => ReactNode;
  /** Shown under the search field, with the current search text. */
  action: (search: string) => ReactNode;
}) {
  const { t } = useI18n();
  const data = useExercises();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  if (!data) return null;

  const { exercises, categories } = data;
  const known = new Set(categories.map((category) => category.id));
  const found = exercises.filter(
    ({ fields }) =>
      matches(fields.name, search) && (categoryId === null || fields.categoryId === categoryId),
  );
  const groups = [
    ...categories.map(({ id, fields }) => ({
      id,
      name: fields.name,
      rows: found.filter((row) => row.fields.categoryId === id),
    })),
    {
      id: 'none',
      name: t.noCategory,
      rows: found.filter(({ fields }) => !fields.categoryId || !known.has(fields.categoryId)),
    },
  ].filter((group) => group.rows.length > 0);

  return (
    <>
      <input
        type="search"
        aria-label={t.search}
        placeholder={t.search}
        className="min-h-12 w-full rounded-2xl bg-surface px-4 placeholder:text-muted"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {[
          { id: null, name: t.allCategories },
          ...categories.map(({ id, fields }) => ({ id, name: fields.name })),
        ].map(({ id, name }) => (
          <button
            key={id ?? 'all'}
            type="button"
            aria-pressed={categoryId === id}
            onClick={() => setCategoryId(id)}
            className="min-h-11 shrink-0 rounded-full bg-surface px-4 text-sm font-medium aria-pressed:bg-accent aria-pressed:text-on-accent"
          >
            {name}
          </button>
        ))}
      </div>
      {props.action(search.trim())}
      {groups.map((group) => (
        <section key={group.id}>
          <SectionTitle>{group.name}</SectionTitle>
          <Card className="divide-y divide-line">
            {group.rows.map((row) => (
              <div key={row.id}>{props.renderItem(row)}</div>
            ))}
          </Card>
        </section>
      ))}
      {groups.length === 0 && (
        <p className="p-6 text-center text-muted">
          {exercises.length === 0 ? t.noExercisesYet : t.nothingFound}
        </p>
      )}
    </>
  );
}
