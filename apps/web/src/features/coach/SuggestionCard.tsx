import type { SuggestedChange, SuggestedPlan } from '@fit-track/contracts';
import { presetOf } from '@fit-track/domain';
import { useState, type ReactNode } from 'react';
import { Sheet } from '../../components/Sheet.tsx';
import { useToast } from '../../components/toast.tsx';
import { Button, Card } from '../../components/ui.tsx';
import {
  acceptSuggestion,
  isOutdated,
  rejectSuggestion,
  wasEditedSince,
  type SuggestionContext,
  type SuggestionRow,
} from '../../data/suggestions.ts';
import { formatSet } from '../../format.ts';
import { useI18n } from '../../i18n.ts';
import { useSession } from '../../session.tsx';

export function SuggestionCard(props: { suggestion: SuggestionRow; context: SuggestionContext }) {
  const { suggestion, context } = props;
  const { t, locale } = useI18n();
  const { store } = useSession();
  const showToast = useToast();
  const [skipped, setSkipped] = useState<number[]>([]);
  const [rejecting, setRejecting] = useState(false);
  const [working, setWorking] = useState(false);
  const { title, reason, agent, createdAt, changes } = suggestion.fields;
  const plan = changes.find((change) => change.type === 'save_plan');
  // New categories come with the exercises that need them.
  const choices = changes.flatMap((change, index) =>
    change.type === 'create_category' || change.type === 'save_plan' || plan
      ? []
      : [{ change, index, outdated: isOutdated(change, context) }],
  );
  const possible = plan
    ? !isOutdated(plan, context)
    : choices.some(({ index, outdated }) => !outdated && !skipped.includes(index));
  const chosen = choices.filter(({ index, outdated }) => !outdated && !skipped.includes(index));

  async function decide(decision: Promise<() => void>, message: string) {
    setWorking(true);
    try {
      const undo = await decision;
      showToast({ message, action: { label: t.undo, run: undo } });
    } finally {
      setWorking(false);
    }
  }

  return (
    <Card className="proposed">
      <article aria-label={title} className="p-4">
        <p className="text-sm text-muted">
          {agent} ·{' '}
          {new Date(createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
        </p>
        <h3 className="text-lg font-bold break-words">
          {plan ? (plan.isNew ? t.newPlanNamed(title) : t.changePlanNamed(title)) : title}
        </h3>
        <p className="break-words whitespace-pre-line">{reason}</p>
        {plan ? (
          <PlanPreview plan={plan} suggestion={suggestion} context={context} />
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {choices.map(({ change, index, outdated }) => (
              <li key={index}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-accent"
                    disabled={outdated}
                    checked={!outdated && !skipped.includes(index)}
                    onChange={(event) =>
                      setSkipped(
                        event.target.checked
                          ? skipped.filter((other) => other !== index)
                          : [...skipped, index],
                      )
                    }
                  />
                  <ChangeText change={change} all={changes} context={context} outdated={outdated} />
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2 pt-4">
          <Button
            className="flex-1"
            disabled={!possible || working}
            onClick={() =>
              void decide(acceptSuggestion(store, suggestion, skipped), t.suggestionAccepted)
            }
          >
            {chosen.length < choices.length ? t.acceptSome(chosen.length) : t.accept}
          </Button>
          <Button variant="danger" disabled={working} onClick={() => setRejecting(true)}>
            {t.reject}
          </Button>
        </div>
      </article>
      {rejecting && (
        <RejectSheet
          onClose={() => setRejecting(false)}
          onReject={(answer) => {
            setRejecting(false);
            void decide(rejectSuggestion(store, suggestion, answer), t.suggestionRejected);
          }}
        />
      )}
    </Card>
  );
}

function RejectSheet(props: { onReject: (answer: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [answer, setAnswer] = useState('');
  return (
    <Sheet
      title={t.rejectTitle}
      onClose={props.onClose}
      footer={
        <Button className="min-h-14 w-full text-lg" onClick={() => props.onReject(answer)}>
          {t.reject}
        </Button>
      }
    >
      <textarea
        aria-label={t.rejectAnswer}
        placeholder={t.rejectAnswer}
        maxLength={500}
        rows={3}
        className="block w-full rounded-2xl bg-surface p-4 placeholder:text-muted"
        value={answer}
        onChange={(event) => setAnswer(event.target.value)}
      />
      <p className="px-4 pt-2 text-sm text-muted">{t.rejectHint}</p>
    </Sheet>
  );
}

function ChangeText(props: {
  change: SuggestedChange;
  all: SuggestedChange[];
  context: SuggestionContext;
  outdated: boolean;
}) {
  const { change, all, context, outdated } = props;
  const { t } = useI18n();

  function category(id: string | null): string {
    const existing = id && context.categories.get(id);
    if (existing && existing.deletedAt === null) return existing.name;
    const created = all.find(
      (other) => other.type === 'create_category' && other.categoryId === id,
    );
    return created?.type === 'create_category' ? t.newCategoryNamed(created.name) : t.noCategory;
  }

  let title: ReactNode = '';
  const details: string[] = [];
  if (change.type === 'create_exercise') {
    const preset = presetOf(change);
    title = t.newExerciseNamed(change.name);
    details.push(category(change.categoryId), preset ? t.presets[preset] : t.customType);
  } else if (change.type === 'change_exercise') {
    const current = context.exercises.get(change.exerciseId);
    title = current?.name ?? t.unknownExercise;
    if (change.name !== undefined) details.push(t.renameTo(change.name));
    if (change.categoryId !== undefined) {
      details.push(`${category(current?.categoryId ?? null)} → ${category(change.categoryId)}`);
    }
  } else if (change.type === 'rename_category') {
    title = t.categoryNamed(context.categories.get(change.categoryId)?.name ?? '');
    details.push(t.renameTo(change.name));
  }
  return (
    <span className={`min-w-0 break-words ${outdated ? 'text-muted line-through' : ''}`}>
      {title}
      <span className="block text-sm text-muted">
        {outdated ? t.noLongerExists : details.join(' · ')}
      </span>
    </span>
  );
}

function PlanPreview(props: {
  plan: SuggestedPlan;
  suggestion: SuggestionRow;
  context: SuggestionContext;
}) {
  const { plan, suggestion, context } = props;
  const i18n = useI18n();
  const { t } = i18n;
  if (isOutdated(plan, context)) return <p className="pt-3 text-warning">{t.planMissing}</p>;

  const created = new Map(
    suggestion.fields.changes.flatMap((change) =>
      change.type === 'create_exercise' ? [[change.exerciseId, change] as const] : [],
    ),
  );
  const exerciseOf = (id: string) => context.exercises.get(id) ?? created.get(id);
  const unused = [...(context.planExercises.get(plan.planId) ?? [])];
  const describe = (entry: SuggestedPlan['exercises'][number]) => {
    const exercise = exerciseOf(entry.exerciseId);
    const values = exercise ? formatSet(entry, exercise, i18n) : '–';
    return [t.setCount(entry.setCount), entry.target, values === '–' ? '' : values]
      .filter(Boolean)
      .join(' · ');
  };
  const rows = plan.exercises.map((entry) => {
    const at = unused.findIndex(({ fields }) => fields.exerciseId === entry.exerciseId);
    const before = at < 0 ? undefined : unused.splice(at, 1)[0]?.fields;
    const now = describe(entry);
    const was = before && describe(before);
    return { entry, now, was: was === now ? undefined : was, isNew: !plan.isNew && !before };
  });
  return (
    <>
      <ol className="mt-3 divide-y divide-line border-y border-line">
        {rows.map(({ entry, now, was, isNew }, index) => (
          <li
            key={index}
            className={`py-2 ${entry.supersetId ? 'border-l-4 border-l-accent pl-3' : ''}`}
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words">
                {exerciseOf(entry.exerciseId)?.name ?? t.unknownExercise}
              </span>
              {created.has(entry.exerciseId) ? (
                <Badge>{t.newExercise}</Badge>
              ) : (
                isNew && <Badge>{t.addedToPlan}</Badge>
              )}
            </span>
            <span className="block text-sm text-muted">
              {was && <s className="mr-2">{was}</s>}
              {now}
            </span>
            {entry.note && <span className="block text-sm text-muted">{entry.note}</span>}
          </li>
        ))}
        {unused.map(({ id, fields }) => (
          <li key={id} className="flex items-baseline justify-between gap-3 py-2 text-muted">
            <s>{exerciseOf(fields.exerciseId)?.name ?? t.unknownExercise}</s>
            <span className="shrink-0 text-sm">{t.removedFromPlan}</span>
          </li>
        ))}
      </ol>
      {wasEditedSince(plan, suggestion.fields.createdAt, context) && (
        <p className="pt-3 text-sm text-warning">{t.planEditedSince}</p>
      )}
    </>
  );
}

function Badge({ children }: { children: ReactNode }) {
  return <span className="shrink-0 text-sm font-semibold text-accent">{children}</span>;
}

export function DecidedSuggestion({ suggestion }: { suggestion: SuggestionRow }) {
  const { t, locale } = useI18n();
  const { title, agent, status, answer, decidedAt, createdAt } = suggestion.fields;
  return (
    <div className="px-4 py-3">
      <p className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate">{title}</span>
        <span className="shrink-0 text-sm text-muted">{t.decisions[status]}</span>
      </p>
      <p className="text-sm text-muted">
        {agent} ·{' '}
        {new Date(decidedAt ?? createdAt).toLocaleDateString(locale, { dateStyle: 'medium' })}
        {answer && ` · ${answer}`}
      </p>
    </div>
  );
}
