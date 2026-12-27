import { metrics as allMetrics, type Metric } from '@fit-track/contracts';
import {
  STEP,
  clampValue,
  hasDecimals,
  parseInput,
  toInput,
  type SetValues,
} from '@fit-track/domain';
import { Delete } from 'lucide-react';
import { useRef, useState } from 'react';
import { useAutosave } from '../../components/ui.tsx';
import { useI18n } from '../../i18n.ts';

type Drafts = Partial<Record<Metric, string>>;

/** Fields for the values of a set with a large keypad. Values are saved while typing. */
export function ValueKeypad(props: {
  fields: SetValues;
  recorded: Metric[];
  onSave: (values: Partial<SetValues>) => void;
  onDone: (values: Partial<SetValues>) => void;
}) {
  const { fields, recorded, onSave, onDone } = props;
  const { t, locale } = useI18n();
  const metrics = allMetrics.filter((metric) => recorded.includes(metric));
  const [drafts, setDrafts] = useState<Drafts>({});
  const [active, setActive] = useState<Metric>(metrics[0] ?? 'reps');
  // The first key replaces the old value, the following ones add to it.
  const [fresh, setFresh] = useState(true);
  const inputs = useRef<Partial<Record<Metric, HTMLInputElement | null>>>({});
  function changedFields(values: Drafts): Partial<SetValues> {
    const changes: Partial<SetValues> = {};
    for (const metric of metrics) {
      const text = values[metric];
      const value = text === undefined ? undefined : parseInput(metric, text);
      if (value !== undefined && value !== fields[metric]) changes[metric] = value;
    }
    return changes;
  }

  const autosave = useAutosave<Drafts>((values) => {
    const changes = changedFields(values);
    if (Object.keys(changes).length > 0) onSave(changes);
  });

  const textOf = (metric: Metric) => drafts[metric] ?? toInput(metric, fields[metric], locale);
  const isValid = (metric: Metric) => parseInput(metric, textOf(metric)) !== undefined;

  function type(metric: Metric, text: string) {
    const next = { ...drafts, [metric]: text };
    setDrafts(next);
    setFresh(false);
    autosave.queue(next);
  }

  function step(direction: 1 | -1) {
    const value = parseInput(active, textOf(active)) ?? 0;
    type(active, toInput(active, clampValue(active, value + direction * STEP[active]), locale));
    setFresh(true);
  }

  function next() {
    const following = metrics[metrics.indexOf(active) + 1];
    if (following) inputs.current[following]?.focus();
    else done();
  }

  function done() {
    if (!metrics.every(isValid)) return;
    autosave.discard();
    onDone(changedFields(drafts));
  }

  const digit = (key: string) => type(active, fresh ? key : textOf(active) + key);
  const separator = toInput('weight', 1500, locale).charAt(1);
  const isLast = active === metrics.at(-1);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        next();
      }}
    >
      <div className="flex gap-3">
        {metrics.map((metric) => (
          <label
            key={metric}
            className={`min-w-0 flex-1 rounded-2xl border-2 bg-surface px-3 py-2 ${active === metric ? 'border-accent' : 'border-transparent'}`}
          >
            <span className="flex justify-between text-sm text-muted">
              {t.metrics[metric]}
              <span aria-hidden>{t.units[metric]}</span>
            </span>
            <input
              ref={(element) => {
                inputs.current[metric] = element;
              }}
              // Hides the phone's own keyboard but still accepts a real one.
              inputMode="none"
              autoComplete="off"
              aria-label={t.metrics[metric]}
              aria-invalid={!isValid(metric)}
              data-autofocus={metric === metrics[0] || undefined}
              className="w-full bg-transparent text-3xl font-bold tabular-nums outline-none! aria-invalid:text-danger"
              value={textOf(metric)}
              onFocus={(event) => {
                setActive(metric);
                setFresh(true);
                event.target.select();
              }}
              onChange={(event) => type(metric, event.target.value)}
            />
          </label>
        ))}
      </div>
      {/* Keeps the focus in the field while the keypad is used. */}
      <div
        className="mt-3 grid grid-cols-4 gap-2 text-2xl font-medium"
        onPointerDown={(event) => event.preventDefault()}
        onMouseDown={(event) => event.preventDefault()}
      >
        <Key onPress={() => digit('1')}>1</Key>
        <Key onPress={() => digit('2')}>2</Key>
        <Key onPress={() => digit('3')}>3</Key>
        <Key label={t.increase} onPress={() => step(1)} muted>
          +{stepText(active, locale)}
        </Key>
        <Key onPress={() => digit('4')}>4</Key>
        <Key onPress={() => digit('5')}>5</Key>
        <Key onPress={() => digit('6')}>6</Key>
        <Key label={t.decrease} onPress={() => step(-1)} muted>
          −{stepText(active, locale)}
        </Key>
        <Key onPress={() => digit('7')}>7</Key>
        <Key onPress={() => digit('8')}>8</Key>
        <Key onPress={() => digit('9')}>9</Key>
        <Key
          label={t.deleteDigit}
          onPress={() => type(active, fresh ? '' : textOf(active).slice(0, -1))}
          muted
        >
          <Delete aria-hidden className="mx-auto size-6" />
        </Key>
        <Key onPress={() => digit(separator)} disabled={!hasDecimals(active)}>
          {separator}
        </Key>
        <Key onPress={() => digit('0')}>0</Key>
        <button
          type="submit"
          className="col-span-2 min-h-14 rounded-2xl bg-accent text-lg font-semibold text-on-accent active:opacity-80"
        >
          {isLast ? t.done : t.next}
        </button>
      </div>
    </form>
  );
}

function stepText(metric: Metric, locale: string): string {
  return metric === 'duration' ? `${STEP.duration} s` : toInput(metric, STEP[metric], locale);
}

function Key(props: {
  children: React.ReactNode;
  onPress: () => void;
  label?: string;
  muted?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onPress}
      className={`min-h-14 rounded-2xl bg-surface tabular-nums active:bg-line disabled:opacity-30 ${props.muted ? 'text-lg text-accent' : ''}`}
    >
      {props.children}
    </button>
  );
}
