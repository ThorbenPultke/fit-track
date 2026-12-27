import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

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

const SAVE_DELAY_MS = 400;

/**
 * Keeps what is being typed and saves it shortly after, or right away when the field is left or
 * the app goes to the background. Changes from other devices show up while the field is not being edited.
 */
export function useDraft(value: string, save: (value: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const saveRef = useRef(save);

  useEffect(() => {
    saveRef.current = save;
  });

  const flush = () => {
    if (pending.current === null) return;
    saveRef.current(pending.current);
    pending.current = null;
  };

  useEffect(() => {
    if (draft === null) return;
    const timer = setTimeout(flush, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  useEffect(() => {
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      flush();
    };
  }, []);

  return {
    value: draft ?? value,
    onChange: (event: { target: { value: string } }) => {
      pending.current = event.target.value;
      setDraft(event.target.value);
    },
    onBlur: () => {
      flush();
      setDraft(null);
    },
  };
}
