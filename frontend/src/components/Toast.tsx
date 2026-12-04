import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { toastDuration, useToastStore, type ToastItem, type ToastTone } from '../store/toastStore';
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon } from './icons';
import { SpinnerIcon } from './ui';

const EXIT_MS = 140;

const toneIcon: Record<ToastTone, ReactNode> = {
  success: <CheckIcon size={16} className="text-success" />,
  error: <AlertIcon size={16} className="text-error" />,
  running: <span className="text-running"><SpinnerIcon size={16} /></span>,
  neutral: <InfoIcon size={16} className="text-fg-subtle" />,
};

/** One toast. Closes itself after its duration; hovering or focusing it pauses the timer. */
export function Toast({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const remaining = useRef(toastDuration(toast));

  const close = useCallback(() => {
    setLeaving(true);
    setTimeout(() => onDismiss(toast.id), EXIT_MS);
  }, [onDismiss, toast.id]);

  useEffect(() => {
    if (paused || leaving || remaining.current === null) return;
    const started = Date.now();
    const timer = setTimeout(close, remaining.current);
    return () => {
      clearTimeout(timer);
      if (remaining.current !== null) remaining.current = Math.max(0, remaining.current - (Date.now() - started));
    };
  }, [paused, leaving, close]);

  return (
    <div
      role={toast.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto flex w-full items-start gap-2.5 rounded-xl bg-surface-3 py-3 pl-3.5 pr-2 text-body-sm text-fg shadow-float md:w-[360px] ${leaving ? 'animate-toast-out' : 'animate-toast-in'}`}
    >
      <span className="mt-px flex shrink-0">{toneIcon[toast.tone]}</span>
      <p className="min-w-0 flex-1 break-words">{toast.message}</p>
      {toast.action && (
        <button type="button"
          onClick={() => { toast.action!.onClick(); close(); }}
          className="-my-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-label text-accent-text transition-colors hover:bg-surface-4 hover:text-fg focus-visible:outline-offset-0">
          {toast.action.label}
        </button>
      )}
      <button type="button" aria-label="Close" onClick={close}
        className="-my-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-4 hover:text-fg focus-visible:outline-offset-0">
        <CloseIcon size={14} />
      </button>
    </div>
  );
}

/**
 * Where toasts appear: bottom-right on desktop (lifted above the minimap when one is on screen), top of the screen on
 * phones. Mounted once at the app root.
 */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  return createPortal(
    <section aria-label="Notifications"
      className="pointer-events-none fixed inset-x-3 top-[68px] z-[60] flex flex-col gap-2 md:inset-x-auto md:right-4 md:top-auto md:bottom-[var(--rg-toast-bottom)]">
      {toasts.map((t) => <Toast key={t.id} toast={t} onDismiss={dismiss} />)}
    </section>,
    document.body,
  );
}
