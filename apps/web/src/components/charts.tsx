import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

export interface ChartPoint {
  /** For example a day or a month. */
  label: string;
  value: number;
}

interface ChartProps {
  title: string;
  points: ChartPoint[];
  format: (value: number) => string;
}

const HEIGHT = 160;

/** Follows a finger, a mouse or the arrow keys. Works like a slider for screen readers. */
function useSelection(points: ChartPoint[], format: ChartProps['format'], title: string) {
  const [selected, setSelected] = useState<number | null>(null);
  const last = points.length - 1;
  const index = Math.min(selected ?? last, last);
  const point = points[index];

  function pick(event: PointerEvent<HTMLElement>, positionOf: (x: number) => number) {
    const box = event.currentTarget.getBoundingClientRect();
    const position = positionOf((event.clientX - box.left) / box.width);
    setSelected(Math.min(Math.max(position, 0), last));
  }

  function onKeyDown(event: KeyboardEvent) {
    const target = {
      ArrowLeft: Math.max(index - 1, 0),
      ArrowRight: Math.min(index + 1, last),
      Home: 0,
      End: last,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    setSelected(target);
  }

  return {
    index,
    point,
    pick,
    slider: {
      role: 'slider',
      tabIndex: 0,
      'aria-label': title,
      'aria-valuemin': 0,
      'aria-valuemax': last,
      'aria-valuenow': index,
      'aria-valuetext': point && `${point.label}: ${format(point.value)}`,
      onKeyDown,
    },
  };
}

function Readout({ point, format }: { point: ChartPoint; format: ChartProps['format'] }) {
  return (
    <p className="pb-3">
      <span className="block text-2xl font-bold">{format(point.value)}</span>
      <span className="text-sm text-muted">{point.label}</span>
    </p>
  );
}

function EndLabels({ points }: { points: ChartPoint[] }) {
  return (
    <p className="flex justify-between pt-1 text-xs text-muted">
      <span>{points[0]?.label}</span>
      {points.length > 1 && <span>{points.at(-1)?.label}</span>}
    </p>
  );
}

/** Amounts per week or month. The value of the chosen bar is shown above. */
export function BarChart({ title, points, format }: ChartProps) {
  const { index, point, pick, slider } = useSelection(points, format, title);
  if (!point) return null;
  const max = Math.max(...points.map(({ value }) => value), 0);
  const choose = (event: PointerEvent<HTMLElement>) =>
    pick(event, (x) => Math.floor(x * points.length));
  return (
    <div>
      <Readout point={point} format={format} />
      <div
        {...slider}
        onPointerMove={choose}
        onPointerDown={choose}
        className="flex cursor-default touch-pan-y items-end border-b border-line"
        style={{ height: HEIGHT }}
      >
        {points.map(({ label, value }, position) => (
          <span key={label} className="flex h-full flex-1 items-end justify-center px-px">
            <span
              className={`w-full max-w-6 rounded-t bg-accent ${position === index ? '' : 'opacity-40'}`}
              // A small amount stays visible next to a large one.
              style={{ height: max > 0 && value > 0 ? `max(3px, ${(value / max) * 100}%)` : 0 }}
            />
          </span>
        ))}
      </div>
      <EndLabels points={points} />
    </div>
  );
}

/** Values over time, placed by date. The chosen point is marked and its value shown above. */
export function LineChart({
  title,
  points,
  format,
}: Omit<ChartProps, 'points'> & { points: (ChartPoint & { time: number })[] }) {
  const { index, point, pick, slider } = useSelection(points, format, title);
  const [frame, width] = useWidth();
  const [first, last] = [points[0], points.at(-1)];
  if (!point || !first || !last) return null;

  const values = points.map(({ value }) => value);
  const { low, high, ticks } = scale(Math.min(...values), Math.max(...values));
  const pad = 8;
  const span = last.time - first.time;
  // A single point stands in the middle.
  const share = (time: number) => (span === 0 ? 0.5 : (time - first.time) / span);
  const x = (time: number) => pad + share(time) * (width - 2 * pad);
  const y = (value: number) => pad + (1 - (value - low) / (high - low)) * (HEIGHT - 2 * pad);
  const chosen = points[index] ?? last;
  const choose = (event: PointerEvent<HTMLElement>) =>
    pick(event, (position) => {
      const at = position * width;
      const distances = points.map(({ time }) => Math.abs(x(time) - at));
      return distances.indexOf(Math.min(...distances));
    });

  return (
    <div>
      <Readout point={point} format={format} />
      <div className="flex">
        <div
          {...slider}
          ref={frame}
          onPointerMove={choose}
          onPointerDown={choose}
          className="min-w-0 flex-1 cursor-default touch-pan-y"
          style={{ height: HEIGHT }}
        >
          {width > 0 && (
            <svg width={width} height={HEIGHT} aria-hidden>
              {ticks.map((tick) => (
                <line key={tick} x2={width} y1={y(tick)} y2={y(tick)} className="stroke-line" />
              ))}
              <line
                x1={x(chosen.time)}
                x2={x(chosen.time)}
                y2={HEIGHT}
                className="stroke-muted opacity-50"
              />
              <polyline
                points={points.map(({ time, value }) => `${x(time)},${y(value)}`).join(' ')}
                className="fill-none stroke-accent"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <circle
                cx={x(chosen.time)}
                cy={y(chosen.value)}
                r={5}
                strokeWidth={2}
                className="fill-accent stroke-surface"
              />
            </svg>
          )}
        </div>
        <div aria-hidden className="relative w-16 shrink-0 text-xs text-muted tabular-nums">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
              style={{ top: y(tick) }}
            >
              {format(tick)}
            </span>
          ))}
        </div>
      </div>
      <div className="pr-16">
        <EndLabels points={points} />
      </div>
    </div>
  );
}

/** Round grid lines around the values. The axis need not start at zero for a line. */
function scale(min: number, max: number) {
  const spread = max - min || Math.abs(max) * 0.2 || 1;
  const power = 10 ** Math.floor(Math.log10(spread / 2));
  const step = Math.max(
    1,
    [1, 2, 5, 10].map((factor) => factor * power).find((size) => spread / size <= 3) ?? spread,
  );
  const low = Math.max(0, Math.floor(min / step) * step);
  const high = Math.max(Math.ceil(max / step) * step, low + step);
  const ticks: number[] = [];
  for (let tick = low; tick <= high; tick += step) ticks.push(tick);
  return { low, high, ticks };
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A row of choices of which one is active. */
export function Choices<T extends string>(props: {
  label: string;
  options: readonly T[];
  names: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={props.label} className="flex flex-wrap gap-2">
      {props.options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === props.value}
          onClick={() => props.onChange(option)}
          className={`min-h-11 rounded-full px-3.5 font-semibold ${option === props.value ? 'bg-accent text-on-accent' : 'bg-line/60'}`}
        >
          {props.names[option]}
        </button>
      ))}
    </div>
  );
}

export function StatTile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-3xl bg-surface p-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-xl font-bold break-words">{children}</dd>
    </div>
  );
}
