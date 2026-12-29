import { WEEKLY_SETS_GOAL, findInsights, type Hint } from '@fit-track/domain';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, EyeOff, Star } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useToast } from '../../components/toast.tsx';
import { Button, Card, Page, SectionTitle } from '../../components/ui.tsx';
import { useHistory, type TrainingHistory } from '../../data/performed.ts';
import { useSettings } from '../../data/settings.ts';
import { loadSuggestions } from '../../data/suggestions.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';
import { DecidedSuggestion, SuggestionCard } from './SuggestionCard.tsx';
import { useHintText } from './use-hint-text.ts';

export function CoachPage() {
  const { t } = useI18n();
  const { store, sync } = useSession();
  const { showHints } = useSettings();
  const history = useHistory(store);
  const loaded = useLiveQuery(() => loadSuggestions(store), [store]);
  const [showDecided, setShowDecided] = useState(false);

  // An agent has often just made a suggestion when somebody looks here.
  useEffect(() => sync.requestSync(), [sync]);

  if (!history || !loaded) return null;
  const { suggestions, context } = loaded;
  const pending = suggestions.filter(({ fields }) => fields.status === 'pending');
  const decided = suggestions.filter(({ fields }) => fields.status !== 'pending');
  return (
    <Page title={t.coach}>
      {pending.length > 0 && (
        <>
          <SectionTitle>{t.suggestions}</SectionTitle>
          <div className="grid gap-4">
            {pending.map((row) => (
              <SuggestionCard key={row.id} suggestion={row} context={context} />
            ))}
          </div>
        </>
      )}
      {showHints && <Training history={history} />}
      {decided.length > 0 && (
        <>
          <SectionTitle>{t.earlierSuggestions}</SectionTitle>
          <Card className="divide-y divide-line">
            {decided.slice(0, showDecided ? undefined : 3).map((row) => (
              <DecidedSuggestion key={row.id} suggestion={row} />
            ))}
            {decided.length > 3 && !showDecided && (
              <Button
                variant="plain"
                className="w-full rounded-none!"
                onClick={() => setShowDecided(true)}
              >
                {t.showAll}
              </Button>
            )}
          </Card>
        </>
      )}
      <Card className="mt-6">
        <Link to="/agents" className="flex min-h-14 items-center justify-between gap-3 p-4">
          <span>
            <span className="font-semibold">{t.agents}</span>
            <span className="block text-sm text-muted">{t.agentsHint}</span>
          </span>
          <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
        </Link>
      </Card>
    </Page>
  );
}

function Training({ history }: { history: TrainingHistory }) {
  const { t } = useI18n();
  const [now] = useState(() => new Date());
  const { hints, weeklySets } = useMemo(() => findInsights(history, now), [history, now]);
  return (
    <>
      <SectionTitle>{t.hintsTitle}</SectionTitle>
      <Card className={`divide-y divide-line ${hints.length > 0 ? 'proposed' : ''}`}>
        {hints.length === 0 && <p className="p-4 text-muted">{t.noHints}</p>}
        {hints.map((hint) => (
          <HintItem key={hintKey(hint)} hint={hint} history={history} />
        ))}
      </Card>
      <WeeklySetsCard history={history} weeklySets={weeklySets} />
    </>
  );
}

function hintKey(hint: Hint): string {
  if ('exerciseId' in hint) return hint.exerciseId;
  return hint.kind === 'focus' ? hint.categoryId : hint.kind;
}

function HintItem({ hint, history }: { hint: Hint; history: TrainingHistory }) {
  const { t } = useI18n();
  const { store } = useSession();
  const showToast = useToast();
  const { title, text } = useHintText()(hint, history);
  if (!('exerciseId' in hint)) {
    return (
      <div className="p-4">
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-muted">{text}</p>
      </div>
    );
  }
  const { exerciseId } = hint;
  const name = history.exercises.get(exerciseId)?.name ?? t.unknownExercise;
  const hide = (hintsOff: boolean) => void store.update('exercises', exerciseId, { hintsOff });
  return (
    <div className="flex items-start">
      <Link
        to="/statistics/exercises/$id"
        params={{ id: exerciseId }}
        className="min-w-0 flex-1 p-4 pr-0"
      >
        <span className="block text-sm font-semibold text-muted">{name}</span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{text}</span>
      </Link>
      <button
        type="button"
        aria-label={t.hideHints(name)}
        onClick={() => {
          hide(true);
          showToast({
            message: t.hintsHidden,
            action: { label: t.undo, run: () => hide(false) },
          });
        }}
        className="grid size-13 shrink-0 place-items-center text-muted"
      >
        <EyeOff aria-hidden className="size-5" />
      </button>
    </div>
  );
}

function WeeklySetsCard(props: {
  history: TrainingHistory;
  weeklySets: ReturnType<typeof findInsights>['weeklySets'];
}) {
  const { history, weeklySets } = props;
  const { t, locale } = useI18n();
  const { store } = useSession();
  const [showAll, setShowAll] = useState(false);
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  const known = new Map(weeklySets.map((entry) => [entry.categoryId, entry]));
  const rows = [
    ...weeklySets,
    ...[...history.categories.keys()]
      .filter((id) => !known.has(id))
      .map((categoryId) => ({ categoryId, setsPerWeek: 0, daysPerWeek: 0 })),
  ];
  const isFocus = (id: string | null) => Boolean(id && history.categories.get(id)?.focus);
  const visible = showAll
    ? rows
    : rows.filter(({ categoryId, setsPerWeek }) => setsPerWeek > 0 || isFocus(categoryId));
  return (
    <>
      <SectionTitle>{t.weeklySets}</SectionTitle>
      <Card className="divide-y divide-line">
        {visible.map(({ categoryId, setsPerWeek, daysPerWeek }) => {
          const name = (categoryId && history.categories.get(categoryId)?.name) || t.noCategory;
          const enough = setsPerWeek >= WEEKLY_SETS_GOAL;
          return (
            <div key={categoryId ?? 'none'} className="flex min-h-14 items-center">
              <div className="min-w-0 flex-1 py-3 pl-4">
                <p className="flex justify-between gap-3">
                  <span className="truncate">{name}</span>
                  <span className="shrink-0 text-sm text-muted tabular-nums">
                    {setsPerWeek === 0
                      ? t.notTrained
                      : `${t.setsAndDays(number(setsPerWeek), number(daysPerWeek))}${enough ? ' ✓' : ''}`}
                  </span>
                </p>
                <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${Math.min(100, (setsPerWeek / WEEKLY_SETS_GOAL) * 100)}%` }}
                  />
                </div>
              </div>
              {categoryId ? (
                <button
                  type="button"
                  aria-label={t.focusOn(name)}
                  aria-pressed={isFocus(categoryId)}
                  onClick={() =>
                    void store.update('categories', categoryId, { focus: !isFocus(categoryId) })
                  }
                  className="grid size-13 shrink-0 place-items-center text-muted aria-pressed:text-accent"
                >
                  <Star
                    aria-hidden
                    className="size-5"
                    fill={isFocus(categoryId) ? 'currentColor' : 'none'}
                  />
                </button>
              ) : (
                <span className="w-13 shrink-0" />
              )}
            </div>
          );
        })}
        {visible.length < rows.length && (
          <Button variant="plain" className="w-full rounded-none!" onClick={() => setShowAll(true)}>
            {t.showAllCategories}
          </Button>
        )}
      </Card>
      <p className="px-4 pt-2 text-sm text-muted">{t.weeklySetsHint(WEEKLY_SETS_GOAL)}</p>
    </>
  );
}
