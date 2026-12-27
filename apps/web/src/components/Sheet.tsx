import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { useI18n } from '../i18n.ts';

/** A dialog that slides over the bottom on phones and sits in the middle on larger screens. */
export function Sheet(props: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  tall?: boolean;
}) {
  const { title, onClose, children, footer, tall } = props;
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`mx-auto mt-auto mb-0 w-full max-w-xl rounded-t-3xl bg-canvas text-ink backdrop:bg-black/50 md:mb-auto md:rounded-3xl ${tall ? 'h-[92dvh] md:h-[80dvh]' : 'max-h-[92dvh]'}`}
    >
      <div className={`flex flex-col ${tall ? 'h-full' : 'max-h-[92dvh]'}`}>
        <header className="flex items-center justify-between gap-2 py-2 pr-2 pl-5">
          <h2 className="truncate text-lg font-bold">{title}</h2>
          <button
            type="button"
            aria-label={t.close}
            onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted"
          >
            <X aria-hidden className="size-6" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {children}
        </div>
        <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>
      </div>
    </dialog>
  );
}
