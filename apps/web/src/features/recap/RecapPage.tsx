import { recapOf, type Recap } from '@fit-track/domain';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Share, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useHistory, type TrainingHistory } from '../../data/performed.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { useFormats } from '../statistics/use-formats.ts';
import { shareCard } from './share-card.ts';
import { useRecapYear } from './use-recap-year.ts';

export function RecapPage() {
  const { store } = useSession();
  const year = useRecapYear();
  const history = useHistory(store);
  const recap = useMemo(
    () => (history && year !== null ? recapOf(history.workouts, year) : null),
    [history, year],
  );
  if (year === null || (history && !recap)) return <Navigate to="/" replace />;
  return history && recap && <Story recap={recap} history={history} />;
}

function Story({ recap, history }: { recap: Recap; history: TrainingHistory }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const ref = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const slides = useSlides(recap, history);
  const last = slides.length - 1;
  const close = () => void navigate({ to: '/' });
  const go = (step: number) => setIndex(Math.min(Math.max(index + step, 0), last));

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={t.recapTitle(recap.year)}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') go(1);
        if (event.key === 'ArrowLeft') go(-1);
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-linear-to-br from-[#003f45] to-[#00171a] text-white"
    >
      <div className="mx-auto flex h-full max-w-lg flex-col px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div aria-hidden className="flex gap-1">
          {slides.map((_, position) => (
            <span
              key={position}
              className={`h-1 flex-1 rounded-full ${position <= index ? 'bg-white' : 'bg-white/30'}`}
            />
          ))}
        </div>
        <button
          type="button"
          aria-label={t.close}
          onClick={close}
          className="-mr-3 grid size-12 place-items-center self-end rounded-full"
        >
          <X aria-hidden className="size-6" />
        </button>
        <div aria-live="polite" className="grid min-h-0 flex-1 content-center overflow-y-auto">
          {slides[index]}
        </div>
        <div className="flex justify-between pt-4">
          <StepButton label={t.previous} hidden={index === 0} onClick={() => go(-1)}>
            <ChevronLeft aria-hidden className="size-7" />
          </StepButton>
          <StepButton label={t.next} hidden={index === last} onClick={() => go(1)}>
            <ChevronRight aria-hidden className="size-7" />
          </StepButton>
        </div>
      </div>
    </dialog>
  );
}

function StepButton(props: {
  label: string;
  hidden: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      onClick={props.onClick}
      className={`grid size-16 place-items-center rounded-full bg-white/15 ${props.hidden ? 'invisible' : ''}`}
    >
      {props.children}
    </button>
  );
}

function useSlides(recap: Recap, history: TrainingHistory): ReactNode[] {
  const { t } = useI18n();
  const formats = useFormats();
  const { profile } = useSession();
  const { year, totals, favourite, improvement, records, streak } = recap;
  const nameOf = (id: string) => history.exercises.get(id)?.name ?? t.unknownExercise;
  const title = t.recapTitle(year);
  const time = formats.total('duration', totals.duration);

  const slides: ReactNode[] = [
    <Slide key="intro" text={t.recapHello(profile.name)} value={title} after={t.recapIntro} />,
    <Slide key="workouts" text={t.recapWorkouts} value={formats.number(totals.workouts)}>
      {totals.duration > 0 && <Fact label={t.totals.duration} value={time} />}
      <Fact label={t.totals.sets} value={formats.number(totals.sets)} />
    </Slide>,
  ];
  if (totals.volume > 0) {
    slides.push(
      <Slide
        key="volume"
        text={t.recapVolume}
        value={formats.total('volume', totals.volume)}
        after={t.recapCars(formats.number(totals.volume / CAR_GRAMS), totals.volume >= CAR_GRAMS)}
      />,
    );
  }
  slides.push(<Heatmap key="days" recap={recap} />);
  if (favourite) {
    slides.push(
      <Slide
        key="favourite"
        text={t.recapFavourite}
        value={nameOf(favourite.exerciseId)}
        after={`${t.workoutCount(favourite.workouts)} · ${t.setCount(favourite.sets)}`}
      />,
    );
  }
  if (improvement) {
    slides.push(
      <Slide
        key="improvement"
        text={t.recapImprovement}
        value={`+${improvement.percent} %`}
        after={`${nameOf(improvement.exerciseId)}: ${formats.measure('oneRepMax', improvement.from)} → ${formats.measure('oneRepMax', improvement.to)} (${t.measures.oneRepMax})`}
      />,
    );
  }
  slides.push(
    <Slide key="streak" text={t.recapStreak} value={t.weekCount(streak)}>
      {records > 0 && <Fact label={t.recapRecords} value={formats.number(records)} />}
    </Slide>,
  );

  const facts: [string, string][] = [
    [t.totals.workouts, formats.number(totals.workouts)],
    [t.totals.duration, time],
    [t.totals.volume, formats.total('volume', totals.volume)],
    [t.recapStreakShort, t.weekCount(streak)],
    ...(records > 0 ? [[t.recapRecords, formats.number(records)] as [string, string]] : []),
    ...(favourite
      ? [[t.recapFavouriteShort, nameOf(favourite.exerciseId)] as [string, string]]
      : []),
  ];
  slides.push(
    <div key="card">
      <h2 className="pb-6 text-4xl font-bold">{title}</h2>
      <dl className="grid gap-3 rounded-3xl bg-white/10 p-6">
        {facts.map(([label, value]) => (
          <Fact key={label} label={label} value={value} />
        ))}
      </dl>
      <button
        type="button"
        onClick={() => void shareCard(title, facts, `fit-track-${year}.png`)}
        className="mt-6 flex min-h-13 w-full items-center justify-center gap-2 rounded-full bg-white font-semibold text-[#003f45]"
      >
        <Share aria-hidden className="size-5" />
        {t.recapShare}
      </button>
    </div>,
  );
  return slides;
}

/** A small car weighs about 1,200 kg. */
const CAR_GRAMS = 1_200_000;

function Slide(props: { text: string; value: string; after?: string; children?: ReactNode }) {
  return (
    <div>
      <p className="text-xl text-white/80">{props.text}</p>
      <p className="py-3 text-5xl font-bold tracking-tight break-words hyphens-auto">
        {props.value}
      </p>
      {props.after && <p className="text-xl">{props.after}</p>}
      {props.children && <dl className="grid gap-3 pt-6 text-xl">{props.children}</dl>}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-white/80">{label}</dt>
      <dd className="min-w-0 text-right font-semibold break-words">{value}</dd>
    </div>
  );
}

const SHADES = ['bg-white/10', 'bg-[#1d767c]', 'bg-[#2ec4cc]', 'bg-[#b9f3f6]'];

/** One row per month, one square per day. Brighter means more sets. */
function Heatmap({ recap: { year, days } }: { recap: Recap }) {
  const { t, locale } = useI18n();
  const most = Math.max(...days.flat());
  const active = days.flat().filter((sets) => sets > 0).length;
  const month = new Intl.DateTimeFormat(locale, { month: 'short' });
  return (
    <div>
      <p className="text-xl text-white/80">{t.recapDays}</p>
      <p className="py-3 text-5xl font-bold tracking-tight">{t.dayCount(active)}</p>
      <div aria-hidden className="grid gap-1 pt-4">
        {days.map((sets, index) => (
          <div key={index} className="grid grid-cols-[2.5rem_repeat(31,1fr)] items-center gap-0.5">
            <span className="text-xs text-white/80">{month.format(new Date(year, index, 1))}</span>
            {sets.map((count, day) => (
              <span
                key={day}
                className={`aspect-square rounded-xs ${SHADES[count === 0 ? 0 : Math.ceil((count / most) * 3)]}`}
              />
            ))}
          </div>
        ))}
      </div>
      <p aria-hidden className="flex items-center gap-1 pt-4 text-sm text-white/80">
        {t.fewerSetsLegend}
        {SHADES.map((shade) => (
          <span key={shade} className={`size-3 rounded-xs ${shade}`} />
        ))}
        {t.moreSetsLegend}
      </p>
    </div>
  );
}
