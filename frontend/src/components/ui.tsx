import type {
  ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, RefObject, SelectHTMLAttributes, TextareaHTMLAttributes,
} from 'react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertIcon, CloseIcon } from './icons';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'subtle';
type Size = 'xs' | 'sm' | 'md';

// hover and press styles sit behind `enabled:` so a disabled button never reacts to the pointer
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg enabled:hover:bg-accent-hover enabled:active:bg-accent-pressed',
  secondary: 'border border-border bg-surface text-fg enabled:hover:border-border-strong enabled:hover:bg-surface-2',
  danger: 'bg-error text-accent-fg enabled:hover:brightness-110 enabled:active:brightness-95',
  ghost: 'text-fg-muted enabled:hover:bg-surface-2 enabled:hover:text-fg',
  subtle: 'bg-surface-2 text-fg enabled:hover:bg-surface-3',
};

const sizes: Record<Size, string> = {
  xs: 'h-7 px-2 text-xs gap-1 rounded-md',
  sm: 'h-8 px-2.5 text-[13px] gap-1.5 rounded-md',
  md: 'h-9 px-3.5 text-sm gap-2 rounded-lg',
};

const pressable = 'inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium select-none transition-[background-color,border-color,color,box-shadow,transform,filter,opacity] duration-150 enabled:active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 aria-busy:cursor-progress';

export function Button({ variant = 'primary', size = 'md', loading = false, className = '', children, disabled, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button
      type="button"
      className={`${pressable} ${sizes[size]} ${variants[variant]} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <SpinnerIcon />}
      {children}
    </button>
  );
}

/** Square button for a single icon; always give it an aria-label. While loading the icon becomes a spinner. */
export function IconButton({ variant = 'ghost', size = 'md', loading = false, className = '', children, disabled, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  const box = size === 'md' ? 'h-9 w-9 rounded-lg' : size === 'sm' ? 'h-8 w-8 rounded-md' : 'h-7 w-7 rounded-md';
  return (
    <button type="button" className={`${pressable} ${box} ${variants[variant]} ${className}`}
      disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading ? <SpinnerIcon /> : children}
    </button>
  );
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-fg">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-xs text-error-text">{error}</span>
        : hint && <span className="mt-1.5 block text-xs text-fg-subtle">{hint}</span>}
    </label>
  );
}

export const inputClass = 'w-full rounded-lg border border-border bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle transition-[border-color,box-shadow,background-color] duration-150 enabled:hover:border-border-strong focus:border-accent focus:outline-none focus:ring-3 focus:ring-ring disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-fg-faint aria-invalid:border-error aria-invalid:focus:ring-error/30 aria-busy:cursor-progress';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} h-9 ${props.className ?? ''}`} />;
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${inputClass} resize-y py-2 leading-relaxed ${props.className ?? ''}`} />;
}

// a neutral grey chevron reads fine on both themes
const chevron = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%238a8f98' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")";

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      style={{ backgroundImage: chevron, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 0.6rem center', ...props.style }}
      className={`${inputClass} h-9 cursor-pointer appearance-none pr-8 ${props.className ?? ''}`}
    />
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) {
    return null;
  }
  const message = error instanceof Error ? error.message : String(error);
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg bg-error-soft px-3 py-2 text-[13px] text-error-text animate-fade-in">
      <AlertIcon size={15} className="mt-0.5 shrink-0" />
      <span className="min-w-0 break-words">{message}</span>
    </p>
  );
}

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

export const toneClass: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-fg-muted ring-border',
  accent: 'bg-accent-soft text-accent-text ring-accent/20',
  success: 'bg-success-soft text-success-text ring-success/20',
  warning: 'bg-warning-soft text-warning-text ring-warning/25',
  danger: 'bg-error-soft text-error-text ring-error/20',
  // DESIGN.md has no separate info colour: informational uses running
  info: 'bg-running-soft text-running-text ring-running/20',
};

export function Badge({ children, className = '', tone, dot = false }:
  { children: ReactNode; className?: string; tone?: Tone; dot?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${tone ? toneClass[tone] : 'ring-transparent'} ${className}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/** Calls onClose on Escape and on a press outside the element. */
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [ref, open, onClose]);
}

/** Centered dialog on desktop, bottom sheet on phones. */
export function Modal({ title, description, onClose, children, footer, wide = false }:
  { title: string; description?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  // Rendered into <body>: inside the header (backdrop-filter) "fixed" would be relative to the header, not the window.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-overlay backdrop-blur-[2px] animate-fade-in md:items-center md:p-6"
      onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-elevated shadow-pop animate-slide-up md:max-h-[88vh] md:rounded-xl md:animate-pop-in ${wide ? 'md:max-w-3xl' : 'md:max-w-lg'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold text-fg">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-fg-subtle">{description}</p>}
          </div>
          <IconButton aria-label="Close" size="sm" className="-mr-1.5 -mt-1" onClick={onClose}><CloseIcon /></IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-border bg-surface-2/50 px-5 py-3">{footer}</div>}
        <div className="pb-[env(safe-area-inset-bottom)] md:hidden" />
      </div>
    </div>,
    document.body,
  );
}

export function SpinnerIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="animate-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2.5 p-6 text-[13px] text-fg-subtle animate-fade-in">
      <span className="text-accent"><SpinnerIcon size={16} /></span>
      <span>{label}…</span>
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`rounded-md bg-surface-3 animate-shimmer ${className}`} />;
}

export function EmptyState({ icon, title, children, action, className = '' }:
  { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center px-6 py-10 text-center animate-fade-in ${className}`}>
      {icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2 text-fg-subtle">
          {icon}
        </div>
      )}
      <p className="text-sm font-medium text-fg">{title}</p>
      {children && <div className="mt-1 max-w-sm text-[13px] text-fg-subtle">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Card({ children, className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-xl border border-border bg-surface shadow-xs ${className}`} {...props}>{children}</div>;
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-subtle">{children}</h3>
      {aside}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-2 px-1 font-sans text-[10px] font-medium text-fg-subtle">
      {children}
    </kbd>
  );
}

export function Avatar({ name, className = '' }: { name: string; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';
  return (
    <span aria-hidden="true"
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-text ring-1 ring-inset ring-accent/20 ${className}`}>
      {initials}
    </span>
  );
}

export function Count({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warning' | 'accent' }) {
  const cls = tone === 'warning' ? 'bg-warning-soft text-warning-text' : tone === 'accent' ? 'bg-accent text-accent-fg' : 'bg-surface-3 text-fg-muted';
  return <span className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums ${cls}`}>{children}</span>;
}

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  count?: number;
  countTone?: 'neutral' | 'warning' | 'accent';
  disabled?: boolean;
}

/** One tab style for the whole app: "underline" for panels, "segmented" for view switchers. */
export function Tabs<T extends string>({ items, value, onChange, variant = 'underline', label, className = '' }:
  { items: TabItem<T>[]; value: T; onChange: (id: T) => void; variant?: 'underline' | 'segmented'; label?: string; className?: string }) {
  if (variant === 'segmented') {
    return (
      <div role="tablist" aria-label={label} className={`inline-flex items-center gap-0.5 rounded-lg bg-surface-2 p-0.5 ${className}`}>
        {items.map((t) => {
          const active = t.id === value;
          return (
            <button key={t.id} type="button" role="tab" aria-selected={active} disabled={t.disabled} onClick={() => onChange(t.id)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-[background-color,color] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 ${active ? 'bg-surface-4 text-fg' : 'text-fg-subtle enabled:hover:bg-surface-3 enabled:hover:text-fg'}`}>
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div role="tablist" aria-label={label} className={`flex gap-0.5 overflow-x-auto border-b border-border px-2 ${className}`}>
      {items.map((t) => {
        const active = t.id === value;
        return (
          <button key={t.id} type="button" role="tab" aria-selected={active} disabled={t.disabled} onClick={() => onChange(t.id)}
            className={`relative inline-flex h-10 shrink-0 items-center gap-1.5 px-2 text-[13px] font-medium transition-colors after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:rounded-full after:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 ${active ? 'text-fg after:bg-accent' : 'text-fg-subtle after:bg-transparent enabled:hover:text-fg enabled:hover:after:bg-border-strong'}`}>
            {t.icon}
            {t.label}
            {!!t.count && <Count tone={t.countTone}>{t.count}</Count>}
          </button>
        );
      })}
    </div>
  );
}

/** Dropdown panel; place inside a `relative` wrapper. */
export function MenuPanel({ children, className = '', align = 'right' }: { children: ReactNode; className?: string; align?: 'left' | 'right' }) {
  return (
    <div role="menu"
      className={`absolute top-full z-40 mt-1.5 min-w-56 origin-top-right rounded-xl border border-border bg-elevated p-1 text-sm shadow-pop animate-pop-in ${align === 'right' ? 'right-0' : 'left-0'} ${className}`}>
      {children}
    </div>
  );
}

export function MenuItem({ onClick, children, icon, danger = false, disabled = false, loading = false }:
  { onClick: () => void; children: ReactNode; icon?: ReactNode; danger?: boolean; disabled?: boolean; loading?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} disabled={disabled || loading} aria-busy={loading || undefined}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 ${danger ? 'text-error-text enabled:hover:bg-error-soft focus-visible:bg-error-soft' : 'text-fg enabled:hover:bg-surface-2 focus-visible:bg-surface-2'}`}>
      {(icon || loading) && <span className="flex text-fg-subtle">{loading ? <SpinnerIcon size={15} /> : icon}</span>}
      {children}
    </button>
  );
}
