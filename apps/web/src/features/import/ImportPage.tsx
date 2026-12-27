import {
  convert,
  detectColumns,
  detectOptions,
  importFields,
  normalizeName,
  parseCsv,
  type ColumnMapping,
  type CsvTable,
  type DetectedOptions,
} from '@fit-track/importers';
import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, FileUp } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Button, Card, Page, SectionTitle, Switch } from '../../components/ui.tsx';
import {
  NEW_EXERCISE,
  decodeText,
  matchExercises,
  previewImport,
  runImport,
  trackingFor,
  type ExerciseChoices,
} from '../../data/import.ts';
import type { Change } from '../../data/local-store.ts';
import { formatSet, formatWeight } from '../../format.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { useExercises } from '../exercises/use-exercises.ts';

export function ImportPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const [file, setFile] = useState<{ name: string; table: CsvTable } | null>(null);
  const [failed, setFailed] = useState(false);

  async function read(chosen: File | undefined) {
    if (!chosen) return;
    const table = parseCsv(decodeText(await chosen.arrayBuffer()));
    const readable = table.header.length > 1 && table.rows.length > 0;
    setFailed(!readable);
    setFile(readable ? { name: `${chosen.name}/${chosen.lastModified}`, table } : null);
  }

  return (
    <Page title={t.importData}>
      <Button
        variant="plain"
        className="-ml-4 mb-2"
        onClick={() => void navigate({ to: '/profile' })}
      >
        <ChevronLeft aria-hidden className="inline size-5" />
        {t.profile}
      </Button>
      <p className="px-4 pb-4 text-muted">{t.importIntro}</p>
      <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-3xl bg-surface font-semibold text-accent focus-within:outline-2">
        <FileUp aria-hidden className="size-6" />
        {t.chooseFile}
        <input
          type="file"
          accept=".csv,.txt,.tsv,text/csv"
          className="sr-only"
          onChange={(event) => void read(event.target.files?.[0])}
        />
      </label>
      {failed && (
        <p role="alert" className="p-4 text-danger">
          {t.importUnreadable}
        </p>
      )}
      {file && (
        <Importer
          key={file.name}
          table={file.table}
          monthFirst={locale.toLowerCase() === 'en-us'}
        />
      )}
    </Page>
  );
}

function isComplete(mapping: ColumnMapping): boolean {
  const values = [mapping.weight, mapping.reps, mapping.duration, mapping.distance, mapping.kcal];
  return (
    mapping.date !== undefined &&
    mapping.exercise !== undefined &&
    values.some((column) => column !== undefined)
  );
}

function Importer({ table, monthFirst }: { table: CsvTable; monthFirst: boolean }) {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const { store, profile } = useSession();
  const stored = useExercises()?.exercises;
  const [mapping, setMapping] = useState<ColumnMapping>(() => detectColumns(table));
  // Stays as it was, so that the list does not close while it is edited.
  const [startsIncomplete] = useState(!isComplete(mapping));
  const [corrected, setCorrected] = useState<Partial<DetectedOptions>>({});
  const [corrections, setCorrections] = useState<ExerciseChoices>({});
  const [state, setState] = useState<'ready' | 'working' | 'undone' | { undo: Change[] }>('ready');
  const [imported, setImported] = useState(0);

  const detected = useMemo(
    () => detectOptions(table, mapping, monthFirst ? 'mdy' : 'dmy'),
    [table, mapping, monthFirst],
  );
  const options = useMemo(() => ({ ...detected, ...corrected }), [detected, corrected]);
  const conversion = useMemo(() => convert(table, mapping, options), [table, mapping, options]);
  const matched = useLiveQuery(
    () => matchExercises(store, profile.id, conversion.exercises),
    [store, profile.id, conversion],
  );
  const choices = useMemo(() => ({ ...matched, ...corrections }), [matched, corrections]);
  const preview = useLiveQuery(
    () => previewImport(store, profile.id, conversion, choices),
    [store, profile.id, conversion, choices],
  );

  if (typeof state === 'object' || state === 'undone') {
    return (
      <Card className="mt-6 p-6 text-center">
        <p role="status" className="text-lg font-semibold">
          {state === 'undone' ? t.importUndone : t.importDone(imported)}
        </p>
        {typeof state === 'object' && (
          <Button
            variant="danger"
            onClick={() => {
              void store.write(state.undo);
              setState('undone');
            }}
          >
            {t.importUndo}
          </Button>
        )}
      </Card>
    );
  }
  if (!matched || !preview || !stored) return null;

  const number = new Intl.NumberFormat(locale);
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'medium' });
  const { workouts, exercises, problems } = conversion;
  const [first, latest] = [workouts[0], workouts.at(-1)];
  const isNew = (name: string) => choices[normalizeName(name)] === NEW_EXERCISE;

  async function run() {
    if (!preview) return;
    setState('working');
    const undo = await runImport(store, profile.id, conversion, choices, preview);
    setImported(preview.workouts.length);
    setState({ undo });
  }

  return (
    <>
      <details className="mt-6 overflow-hidden rounded-3xl bg-surface" open={startsIncomplete}>
        <summary className="flex min-h-14 cursor-pointer items-center px-4 font-semibold">
          {t.importColumns}
        </summary>
        <p className="px-4 pb-2 text-sm text-muted">{t.importColumnsHint}</p>
        <div className="divide-y divide-line border-t border-line">
          {importFields.map((field) => (
            <SelectRow
              key={field}
              label={t.importFields[field]}
              value={String(mapping[field] ?? '')}
              onChange={(value) =>
                setMapping({ ...mapping, [field]: value === '' ? undefined : Number(value) })
              }
            >
              <option value="">{t.noColumn}</option>
              {table.header.map((heading, index) => (
                <option key={index} value={index}>
                  {heading || index + 1}
                </option>
              ))}
            </SelectRow>
          ))}
        </div>
      </details>

      <Card className="mt-4 divide-y divide-line">
        <SelectRow
          label={t.dateOrder}
          value={options.dateOrder}
          onChange={(value) =>
            setCorrected({ ...corrected, dateOrder: value as 'dmy', dateOrderUnclear: false })
          }
        >
          <option value="dmy">{t.dateOrders.dmy}</option>
          <option value="mdy">{t.dateOrders.mdy}</option>
        </SelectRow>
        {options.dateOrderUnclear && (
          <p role="alert" className="px-4 py-3 text-sm text-danger">
            {t.dateOrderUnclear}
          </p>
        )}
        {mapping.weight !== undefined && (
          <SelectRow
            label={t.weightUnit}
            value={options.weightUnit}
            onChange={(value) => setCorrected({ ...corrected, weightUnit: value as 'kg' })}
          >
            <option>kg</option>
            <option>lb</option>
          </SelectRow>
        )}
        {mapping.distance !== undefined && (
          <SelectRow
            label={t.distanceUnit}
            value={options.distanceUnit}
            onChange={(value) => setCorrected({ ...corrected, distanceUnit: value as 'km' })}
          >
            <option>km</option>
            <option>m</option>
            <option>mi</option>
          </SelectRow>
        )}
        {conversion.bodyWeightSets > 0 && (
          <Switch
            label={t.importBodyWeight}
            hint={t.importBodyWeightHint(conversion.bodyWeightSets)}
            checked={!options.keepBodyWeight}
            onChange={(checked) => setCorrected({ ...corrected, keepBodyWeight: !checked })}
          />
        )}
      </Card>

      {exercises.length > 0 && (
        <>
          <SectionTitle aside={number.format(exercises.length)}>{t.importExercises}</SectionTitle>
          <Card className="divide-y divide-line">
            {/* New ones first, because those may need a decision. */}
            {exercises
              .toSorted(
                (a, b) =>
                  Number(matched[normalizeName(a.name)] !== NEW_EXERCISE) -
                  Number(matched[normalizeName(b.name)] !== NEW_EXERCISE),
              )
              .map(({ name }) => (
                <SelectRow
                  key={name}
                  label={name}
                  value={choices[normalizeName(name)] ?? NEW_EXERCISE}
                  onChange={(value) =>
                    setCorrections({ ...corrections, [normalizeName(name)]: value })
                  }
                  highlighted={isNew(name)}
                >
                  <option value={NEW_EXERCISE}>{t.importNewExercise}</option>
                  {stored.map(({ id, fields }) => (
                    <option key={id} value={id}>
                      {fields.name}
                    </option>
                  ))}
                </SelectRow>
              ))}
          </Card>
        </>
      )}

      <SectionTitle>{t.importPreview}</SectionTitle>
      <Card className="p-4">
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 [&>dd]:text-right [&>dd]:font-semibold [&>dd]:tabular-nums">
          <dt>{t.importTotal}</dt>
          <dd>{number.format(preview.workouts.length)}</dd>
          <dt>{t.sets}</dt>
          <dd>{number.format(preview.sets)}</dd>
          <dt>{t.volume}</dt>
          <dd>{formatWeight(preview.volume, locale, 0)}</dd>
          {first && latest && (
            <>
              <dt>{t.importPeriod}</dt>
              <dd>
                {day(first.startedAt)} – {day(latest.startedAt)}
              </dd>
            </>
          )}
        </dl>
        {preview.known > 0 && <p className="pt-2 text-muted">{t.importKnown(preview.known)}</p>}
        {problems.length > 0 && (
          <details className="pt-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-danger">
              {t.importSkipped(problems.length)}
            </summary>
            <ul className="text-sm">
              {problems.slice(0, 50).map(({ line, reason }) => (
                <li key={line}>
                  {t.importLine(line)}: {t.importProblems[reason]}
                </li>
              ))}
              {problems.length > 50 && <li>…</li>}
            </ul>
          </details>
        )}
      </Card>
      {latest && (
        <>
          <SectionTitle>{t.importLatest}</SectionTitle>
          <Card className="p-4">
            <p className="font-semibold">
              {[latest.name, day(latest.startedAt)].filter(Boolean).join(' · ')}
            </p>
            {latest.entries.map(({ exercise, sets }) => {
              const file = exercises.find(
                ({ name }) => normalizeName(name) === normalizeName(exercise),
              );
              const target = stored.find(({ id }) => id === choices[normalizeName(exercise)]);
              const tracking = target?.fields ?? (file && trackingFor(file));
              return (
                <p key={exercise} className="pt-1">
                  {target?.fields.name ?? exercise}{' '}
                  <span className="text-muted">
                    {tracking && sets.map((set) => formatSet(set, tracking, i18n)).join(', ')}
                  </span>
                </p>
              );
            })}
          </Card>
        </>
      )}
      <Button
        className="mt-6 w-full"
        disabled={state === 'working' || preview.workouts.length === 0}
        onClick={() => void run()}
      >
        {state === 'working'
          ? t.importing
          : preview.workouts.length > 0
            ? t.importNow(preview.workouts.length)
            : t.importNothing}
      </Button>
    </>
  );
}

function SelectRow(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  highlighted?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid min-h-13 grid-cols-2 items-center gap-3 px-4">
      <label htmlFor={id} className="break-words">
        {props.label}
      </label>
      <select
        id={id}
        className={`min-h-11 w-full min-w-0 bg-surface text-right ${props.highlighted ? 'text-accent' : 'text-muted'}`}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      >
        {props.children}
      </select>
    </div>
  );
}
