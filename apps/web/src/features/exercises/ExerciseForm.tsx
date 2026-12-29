import { formatClock, presetNames, presetOf, trackingOf, type Preset } from '@fit-track/domain';
import { useId, useState, type ReactNode } from 'react';
import { Sheet } from '../../components/Sheet.tsx';
import { Button, Card, Switch } from '../../components/ui.tsx';
import { change } from '../../data/local-store.ts';
import { DEFAULT_REST_SECONDS } from '../../data/rest-timer.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { useExercises, type ExerciseRow } from './use-exercises.ts';

const NEW_CATEGORY = 'new';
const restChoices = [30, 45, 60, 90, 120, 150, 180, 240, 300];

export function ExerciseForm(props: {
  /** Leave out to create a new exercise. */
  exercise?: ExerciseRow;
  name?: string;
  onSaved?: (id: string) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { exercise, onSaved, onDelete, onClose } = props;
  const { t } = useI18n();
  const { store } = useSession();
  const categories = useExercises()?.categories ?? [];
  const fields = exercise?.fields;
  const formId = useId();
  const [name, setName] = useState(fields?.name ?? props.name ?? '');
  const [categoryId, setCategoryId] = useState(fields?.categoryId ?? '');
  const [categoryName, setCategoryName] = useState('');
  const [preset, setPreset] = useState<Preset | ''>(
    fields ? (presetOf(fields) ?? '') : 'weight_reps',
  );
  const [rest, setRest] = useState(fields?.restSeconds?.toString() ?? '');
  const [note, setNote] = useState(fields?.note ?? '');
  const [hints, setHints] = useState(!fields?.hintsOff);
  const canSave = name.trim() !== '' && (categoryId !== NEW_CATEGORY || categoryName.trim() !== '');
  const selected =
    categories.some((category) => category.id === categoryId) || categoryId === NEW_CATEGORY
      ? categoryId
      : '';
  const choices = [...new Set([...restChoices, ...(rest && rest !== '0' ? [Number(rest)] : [])])];

  async function save(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (!canSave) return;
    const id = exercise?.id ?? crypto.randomUUID();
    const newCategoryId = crypto.randomUUID();
    const isNew = categoryId === NEW_CATEGORY;
    const values = {
      name: name.trim(),
      categoryId: isNew ? newCategoryId : categoryId || null,
      restSeconds: rest === '' ? null : Number(rest),
      note: note.trim(),
      // Left out while it is still unset, so that saving other fields does not touch it.
      ...(hints === Boolean(fields?.hintsOff) && { hintsOff: !hints }),
      ...(preset && trackingOf(preset)),
    };
    // Only real changes, so that edits made on another device meanwhile are kept.
    const changed = Object.entries(values).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(fields?.[key as keyof typeof fields]),
    );
    await store.write([
      ...(isNew
        ? [change('categories', newCategoryId, { name: categoryName.trim(), deletedAt: null })]
        : []),
      ...(fields
        ? changed.length > 0
          ? [change('exercises', id, Object.fromEntries(changed))]
          : []
        : [change('exercises', id, { ...values, deletedAt: null })]),
    ]);
    onSaved?.(id);
    onClose();
  }

  return (
    <Sheet
      title={exercise ? t.editExercise : t.newExercise}
      onClose={onClose}
      footer={
        <Button type="submit" form={formId} disabled={!canSave} className="min-h-14 w-full text-lg">
          {t.save}
        </Button>
      }
    >
      <form id={formId} onSubmit={save}>
        <Card className="divide-y divide-line px-4">
          <Field label={t.name}>
            {(id) => (
              <input
                id={id}
                required
                maxLength={120}
                data-autofocus={exercise ? undefined : true}
                className="min-h-14 w-full bg-transparent text-lg font-semibold"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field label={t.category}>
            {(id) => (
              <select
                id={id}
                className={selectStyle}
                value={selected}
                onChange={(event) => setCategoryId(event.target.value)}
              >
                <option value="">{t.noCategory}</option>
                {categories.map(({ id: value, fields: category }) => (
                  <option key={value} value={value}>
                    {category.name}
                  </option>
                ))}
                <option value={NEW_CATEGORY}>{t.newCategory}…</option>
              </select>
            )}
          </Field>
          {categoryId === NEW_CATEGORY && (
            <Field label={t.newCategory}>
              {(id) => (
                <input
                  id={id}
                  autoFocus
                  maxLength={60}
                  className="min-h-14 w-full bg-transparent"
                  value={categoryName}
                  onChange={(event) => setCategoryName(event.target.value)}
                />
              )}
            </Field>
          )}
          <Field label={t.type}>
            {(id) => (
              <select
                id={id}
                className={selectStyle}
                value={preset}
                onChange={(event) => setPreset(event.target.value as Preset)}
              >
                {preset === '' && <option value="">{t.customType}</option>}
                {presetNames.map((option) => (
                  <option key={option} value={option}>
                    {t.presets[option]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t.restTime}>
            {(id) => (
              <select
                id={id}
                className={selectStyle}
                value={rest}
                onChange={(event) => setRest(event.target.value)}
              >
                <option value="">{t.restDefault(formatClock(DEFAULT_REST_SECONDS))}</option>
                <option value="0">{t.restOff}</option>
                {choices
                  .toSorted((a, b) => a - b)
                  .map((seconds) => (
                    <option key={seconds} value={seconds}>
                      {formatClock(seconds)}
                    </option>
                  ))}
              </select>
            )}
          </Field>
          <Field label={t.permanentNote}>
            {(id) => (
              <textarea
                id={id}
                rows={3}
                maxLength={5000}
                className="block w-full bg-transparent py-3"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            )}
          </Field>
          <div className="-mx-4">
            <Switch label={t.exerciseHints} checked={hints} onChange={setHints} />
          </div>
        </Card>
      </form>
      {onDelete && (
        <>
          <Button variant="danger" className="mt-3 w-full" onClick={onDelete}>
            {t.deleteExercise}
          </Button>
          <p className="text-center text-sm text-muted">{t.deleteExerciseHint}</p>
        </>
      )}
    </Sheet>
  );
}

const selectStyle = 'min-h-12 w-full bg-surface';

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="pt-2">
      <label htmlFor={id} className="text-sm text-muted">
        {label}
      </label>
      {children(id)}
    </div>
  );
}
