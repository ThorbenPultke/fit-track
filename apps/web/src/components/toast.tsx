import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

interface Toast {
  message: string;
  action: { label: string; run: () => void };
}

const ToastContext = createContext<(toast: Toast) => void>(() => undefined);

export const useToast = () => useContext(ToastContext);

const VISIBLE_MS = 7_000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const show = useCallback((next: Toast) => setToast({ ...next }), []);
  const close = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(close, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast, close]);

  const view = useMemo(
    () =>
      toast && (
        <Snackbar
          message={toast.message}
          label={toast.action.label}
          onAction={() => {
            toast.action.run();
            close();
          }}
        />
      ),
    [toast, close],
  );

  return (
    <ToastContext value={show}>
      {children}
      {view}
    </ToastContext>
  );
}

export function Snackbar(props: { message: string; label: string; onAction: () => void }) {
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center justify-between rounded-2xl bg-ink py-1 pr-1 pl-4 text-canvas shadow-lg md:bottom-6"
    >
      <span>{props.message}</span>
      <button
        type="button"
        onClick={props.onAction}
        className="min-h-11 px-4 font-semibold underline"
      >
        {props.label}
      </button>
    </div>
  );
}
