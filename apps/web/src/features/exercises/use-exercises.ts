import { useLiveQuery } from 'dexie-react-hooks';
import type { LocalRow } from '../../data/local-store.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';

export type ExerciseRow = LocalRow<'exercises'>;
export type CategoryRow = LocalRow<'categories'>;

/** Exercises and categories that are not deleted, sorted by name. Undefined while loading. */
export function useExercises() {
  const { store } = useSession();
  const { locale } = useI18n();
  return useLiveQuery(async () => {
    const byName = (a: { fields: { name: string } }, b: { fields: { name: string } }) =>
      a.fields.name.localeCompare(b.fields.name, locale);
    const [exercises, categories] = await Promise.all([
      store.db.exercises.filter((row) => row.fields.deletedAt === null).toArray(),
      store.db.categories.filter((row) => row.fields.deletedAt === null).toArray(),
    ]);
    return { exercises: exercises.toSorted(byName), categories: categories.toSorted(byName) };
  }, [store, locale]);
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Finds every word in any order, ignoring accents, so "kurz bank" finds "Kurzhantel-Bankdrücken". */
export function matches(name: string, search: string): boolean {
  const target = plain(name);
  return plain(search)
    .split(/\s+/)
    .every((word) => target.includes(word));
}
