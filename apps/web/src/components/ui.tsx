import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

export function Page(props: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-8">
      <header className="flex min-h-12 items-center justify-between gap-4 pb-4">
        <h1 className="text-3xl font-bold tracking-tight">{props.title}</h1>
        {props.actions}
      </header>
      {props.children}
    </div>
  );
}

export function Card(props: { children: ReactNode; className?: string }) {
  return (
    <section className={`overflow-hidden rounded-3xl bg-surface ${props.className ?? ''}`}>
      {props.children}
    </section>
  );
}

export function SectionTitle(props: { children: ReactNode; aside?: ReactNode }) {
  return (
    <h2 className="flex justify-between px-4 pt-6 pb-2 font-semibold text-muted">
      <span>{props.children}</span>
      {props.aside && <span>{props.aside}</span>}
    </h2>
  );
}

const variants = {
  primary: 'bg-accent text-on-accent font-semibold',
  plain: 'text-accent font-semibold',
  danger: 'text-danger font-semibold',
};

export function Button(
  props: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants },
) {
  const { variant = 'primary', className = '', ...rest } = props;
  return (
    <button
      type="button"
      className={`min-h-11 rounded-full px-5 transition active:scale-[0.98] disabled:opacity-50 ${variants[variant]} ${className}`}
      {...rest}
    />
  );
}

export function Switch(props: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-2">
      <span>
        {props.label}
        {props.hint && <span className="block text-sm text-muted">{props.hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        onChange={(event) => props.onChange(event.target.checked)}
        className="relative h-8 w-13 shrink-0 cursor-pointer appearance-none rounded-full bg-muted/40 transition before:absolute before:top-1 before:left-1 before:size-6 before:rounded-full before:bg-white before:transition checked:bg-accent checked:before:translate-x-5"
      />
    </label>
  );
}

const SAVE_DELAY_MS = 400;

/**
 * Saves the latest queued value shortly after the last change, or right away when the screen is
 * left or the app goes to the background.
 */
export function useAutosave<T>(save: (value: T) => void) {
  const pending = useRef<{ value: T } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saveRef = useRef(save);

  useEffect(() => {
    saveRef.current = save;
  });

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const queued = pending.current;
    pending.current = null;
    if (queued) saveRef.current(queued.value);
  }, []);

  const queue = useCallback(
    (value: T) => {
      pending.current = { value };
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush],
  );

  const discard = useCallback(() => {
    clearTimeout(timer.current);
    pending.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      flush();
    };
  }, [flush]);

  return { queue, flush, discard };
}

/** A text field that saves by itself. Changes from other devices show up while it is not edited. */
export function useDraft(value: string, save: (value: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const { queue, flush } = useAutosave(save);
  return {
    value: draft ?? value,
    onChange: (event: { target: { value: string } }) => {
      queue(event.target.value);
      setDraft(event.target.value);
    },
    onBlur: () => {
      flush();
      setDraft(null);
    },
  };
}
