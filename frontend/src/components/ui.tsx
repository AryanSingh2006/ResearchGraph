import type {
  ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, KeyboardEvent, ReactElement, ReactNode, RefObject, SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { cloneElement, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { EXIT_BASE, EXIT_SLOW, motionAllowed, playExit } from '../lib/motion';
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
  xs: 'h-7 px-2 text-caption gap-1 rounded-md',
  sm: 'h-8 px-2.5 text-label gap-1.5 rounded-md',
  md: 'h-9 px-3.5 text-body gap-2 rounded-lg',
};

// on touch screens every button is at least 44px tall, and icon buttons 44px wide
const pressable = 'pointer-coarse:min-h-11 inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium select-none transition-[background-color,border-color,color,box-shadow,transform,filter,opacity] duration-150 enabled:active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 aria-busy:cursor-progress';

/** Button look for a router Link or an anchor. */
export function buttonClass(variant: Variant = 'primary', size: Size = 'md') {
  // links have no :enabled state, so the hover and press styles are applied directly
  return `${pressable} ${sizes[size]} ${variants[variant].replaceAll('enabled:', '')} active:scale-[0.98]`;
}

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
    <button type="button" className={`${pressable} pointer-coarse:min-w-11 ${box} ${variants[variant]} ${className}`}
      disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading ? <SpinnerIcon /> : children}
    </button>
  );
}

type FieldControlProps = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean };

// only a real control can take the label's id; a wrapper (a select with a button beside it) keeps the wrapping label
function isControl(node: ReactNode): node is ReactElement<FieldControlProps> {
  if (!isValidElement(node)) return false;
  return typeof node.type === 'string'
    ? ['input', 'select', 'textarea'].includes(node.type)
    : node.type === Input || node.type === TextArea || node.type === Select;
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  const id = useId();
  const noteId = error || hint ? `${id}-note` : undefined;
  const note = error ? (
    <span id={noteId} className="mt-1.5 flex items-start gap-1.5 text-caption text-error-text">
      <AlertIcon size={14} className="mt-px shrink-0" />{error}
    </span>
  ) : hint && <span id={noteId} className="mt-1.5 block text-caption text-fg-subtle">{hint}</span>;
  if (!isControl(children)) {
    return (
      <label className="block">
        <span className="mb-1.5 block text-label text-fg">{label}</span>
        {children}
        {note}
      </label>
    );
  }
  // a single control gets an id, its note and its invalid state, so a screen reader reads the error with the field;
  // the note sits outside the label, so the field's name stays just the label
  const controlId = children.props.id ?? `${id}-control`;
  const control = cloneElement(children, {
    id: controlId,
    'aria-describedby': [children.props['aria-describedby'], noteId].filter(Boolean).join(' ') || undefined,
    'aria-invalid': error ? true : children.props['aria-invalid'],
  });
  return (
    <div>
      <label htmlFor={controlId} className="mb-1.5 block text-label text-fg">{label}</label>
      {control}
      {note}
    </div>
  );
}

export const inputClass = 'w-full rounded-lg border border-border bg-surface px-3 text-body text-fg placeholder:text-fg-subtle transition-[border-color,box-shadow,background-color] duration-150 enabled:hover:border-border-strong focus:border-accent focus:outline-none focus:ring-3 focus:ring-ring disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-fg-faint aria-invalid:border-error aria-invalid:focus:ring-error/30 aria-busy:cursor-progress';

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
    <p role="alert" className="flex items-start gap-2 rounded-lg bg-error-soft px-3 py-2 text-body-sm text-error-text animate-fade-in">
      <AlertIcon size={16} className="mt-0.5 shrink-0" />
      <span className="min-w-0 break-words">{message}</span>
    </p>
  );
}

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'error' | 'running';

export const toneClass: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-fg-muted ring-border',
  accent: 'bg-accent-soft text-accent-text ring-accent/20',
  success: 'bg-success-soft text-success-text ring-success/20',
  warning: 'bg-warning-soft text-warning-text ring-warning/25',
  error: 'bg-error-soft text-error-text ring-error/20',
  // DESIGN.md has no separate info colour: informational uses running
  running: 'bg-running-soft text-running-text ring-running/20',
};

export function Badge({ children, className = '', tone, dot = false, title }:
  { children: ReactNode; className?: string; tone?: Tone; dot?: boolean; title?: string }) {
  return (
    <span title={title} className={`inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-micro ring-1 ring-inset ${tone ? toneClass[tone] : 'ring-transparent'} ${className}`}>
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
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [ref, open, onClose]);
}

/** Centered dialog on desktop, bottom sheet on phones. */
export function Modal({ title, description, icon, onClose, children, footer, wide = false, flush = false }:
  { title: string; description?: ReactNode; icon?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
    /** The body draws its own padding, e.g. to run a sticky footer edge to edge. */
    flush?: boolean }) {
  const backdrop = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  // the sheet slides down on phones, the dialog drops back on desktop; then the parent unmounts it
  const close = useCallback(() => {
    if (closing.current) return;
    if (!motionAllowed()) {
      onClose();
      return;
    }
    closing.current = true;
    const phone = !window.matchMedia?.('(min-width: 768px)').matches;
    void Promise.all([
      playExit(panel.current, phone ? 'slide-down' : 'pop', phone ? EXIT_SLOW : EXIT_BASE),
      playExit(backdrop.current, 'fade', phone ? EXIT_SLOW : EXIT_BASE),
    ]).then(() => {
      closing.current = false;
      onClose();
      // a parent that kept the dialog open (for example to ask first) gets it back at rest
      requestAnimationFrame(() => {
        if (panel.current?.isConnected) [panel.current, backdrop.current].forEach((el) => el?.getAnimations().forEach((a) => a.cancel()));
      });
    });
  }, [onClose]);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [close]);
  // focus moves into the dialog when it opens (unless a field took it with autoFocus) and goes back to the
  // control that opened it when it closes
  useLayoutEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  // Tab and Shift+Tab stay inside the dialog
  const trapTab = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !panel.current) return;
    const items = focusables(panel.current);
    if (!items.length) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  // Rendered into <body>: inside the header (backdrop-filter) "fixed" would be relative to the header, not the window.
  return createPortal(
    <div ref={backdrop} className="fixed inset-0 z-50 flex items-end justify-center bg-overlay backdrop-blur-[2px] animate-fade-in md:items-center md:p-6"
      onClick={close}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={trapTab}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl outline-none border border-border bg-elevated shadow-pop animate-slide-up md:max-h-[88vh] md:rounded-xl md:animate-pop-in ${wide ? 'md:max-w-3xl' : 'md:max-w-lg'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div aria-hidden="true" className="flex justify-center pt-2 md:hidden"><span className="h-1 w-9 rounded-full bg-border-strong" /></div>
        <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border py-2.5 pl-5 pr-3">
          <div className="flex min-w-0 items-center gap-2">
            {icon}
            <div className="min-w-0">
              <h2 className="truncate text-title-sm text-fg" title={title}>{title}</h2>
              {description && <p className="mt-0.5 text-body-sm text-fg-subtle">{description}</p>}
            </div>
          </div>
          <IconButton aria-label="Close" size="sm" onClick={close}><CloseIcon /></IconButton>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${flush ? '' : 'p-5'}`}>{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-border bg-surface-2/50 px-5 py-3">{footer}</div>}
        <div className="pb-[env(safe-area-inset-bottom)] md:hidden" />
      </div>
    </div>,
    document.body,
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[hidden], [inert], [aria-hidden="true"]'));
}

/** Arrow keys move focus between the items of a tab list or menu; Home and End jump to the ends. */
function moveFocus(e: KeyboardEvent<HTMLElement>, selector: string, keys: { next: string; prev: string }, activate = false) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)].filter((el) => !(el as HTMLButtonElement).disabled);
  const at = items.indexOf(document.activeElement as HTMLElement);
  let to = -1;
  if (e.key === keys.next) to = at < 0 ? 0 : (at + 1) % items.length;
  else if (e.key === keys.prev) to = at < 0 ? items.length - 1 : (at - 1 + items.length) % items.length;
  else if (e.key === 'Home') to = 0;
  else if (e.key === 'End') to = items.length - 1;
  if (to < 0 || !items[to]) return;
  e.preventDefault();
  items[to].focus();
  if (activate) items[to].click();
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
    <div role="status" className="flex items-center justify-center gap-2.5 p-6 text-body-sm text-fg-subtle animate-fade-in">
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
    <div className={`flex flex-col items-center justify-center px-6 py-12 text-center animate-fade-in ${className}`}>
      {icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2 text-fg-subtle">
          {icon}
        </div>
      )}
      <p className="text-title-sm text-fg">{title}</p>
      {children && <div className="mt-1 max-w-[40ch] text-pretty text-body-sm text-fg-subtle">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Card({ children, className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-xl border border-border bg-surface shadow-xs ${className}`} {...props}>{children}</div>;
}

/** Panel and drawer section label: sentence case, never an uppercase kicker. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex min-h-5 items-center justify-between gap-2">
      <h2 className="text-label text-fg">{children}</h2>
      {aside}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-3 px-1 font-sans text-micro text-fg-subtle">
      {children}
    </kbd>
  );
}

export function Avatar({ name, className = '' }: { name: string; className?: string }) {
  // letters only, so "Linker (embeddings)" gives "LE" and not "L("
  const initials = name.replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';
  return (
    <span aria-hidden="true"
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-4 text-micro text-fg-muted ${className}`}>
      {initials}
    </span>
  );
}

export function Count({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warning' | 'accent' }) {
  // count-attention: a solid warning fill so a waiting approval is seen from across the screen
  const cls = tone === 'warning' ? 'bg-warning text-on-warning' : tone === 'accent' ? 'bg-accent text-accent-fg' : 'bg-surface-3 text-fg-muted';
  return <span className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-micro tabular-nums ${cls}`}>{children}</span>;
}

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  count?: number;
  countTone?: 'neutral' | 'warning' | 'accent';
  disabled?: boolean;
  /** Marks the tab for the demo guide's pointer. */
  demo?: string;
}

/** One tab style for the whole app: "underline" for panels, "segmented" for view switchers. */
export function Tabs<T extends string>({ items, value, onChange, variant = 'underline', label, className = '' }:
  { items: TabItem<T>[]; value: T; onChange: (id: T) => void; variant?: 'underline' | 'segmented'; label?: string; className?: string }) {
  if (variant === 'segmented') {
    return (
      <div role="tablist" aria-label={label} className={`inline-flex items-center gap-0.5 rounded-lg bg-surface-2 p-0.5 ${className}`}
        onKeyDown={(e) => moveFocus(e, '[role="tab"]', { next: 'ArrowRight', prev: 'ArrowLeft' }, true)}>
        {items.map((t) => {
          const active = t.id === value;
          return (
            <button key={t.id} type="button" role="tab" aria-selected={active} tabIndex={active ? 0 : -1} disabled={t.disabled} data-demo={t.demo} onClick={() => onChange(t.id)}
              className={`inline-flex h-7 pointer-coarse:h-11 items-center gap-1.5 rounded-md px-2.5 text-label transition-[background-color,color] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 ${active ? 'bg-surface-4 text-fg' : 'text-fg-subtle enabled:hover:bg-surface-3 enabled:hover:text-fg'}`}>
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div role="tablist" aria-label={label} className={`flex gap-0.5 overflow-x-auto border-b border-border px-2 ${className}`}
      onKeyDown={(e) => moveFocus(e, '[role="tab"]', { next: 'ArrowRight', prev: 'ArrowLeft' }, true)}>
      {items.map((t) => {
        const active = t.id === value;
        return (
          <button key={t.id} type="button" role="tab" aria-selected={active} tabIndex={active ? 0 : -1} disabled={t.disabled} data-demo={t.demo} onClick={() => onChange(t.id)}
            className={`relative inline-flex h-10 pointer-coarse:h-11 shrink-0 items-center gap-1.5 px-2 text-label transition-colors after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:rounded-full after:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 ${active ? 'text-fg after:bg-accent' : 'text-fg-subtle after:bg-transparent enabled:hover:text-fg enabled:hover:after:bg-border-strong'}`}>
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
  const ref = useRef<HTMLDivElement>(null);
  // the first item takes focus, so the menu works from the keyboard straight away
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true });
  }, []);
  return (
    <div role="menu" ref={ref} onKeyDown={(e) => moveFocus(e, '[role="menuitem"]', { next: 'ArrowDown', prev: 'ArrowUp' })}
      className={`absolute top-full z-40 mt-1.5 min-w-56 rounded-xl bg-elevated p-1 text-body-sm shadow-float animate-pop-in ${align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'} ${className}`}>
      {children}
    </div>
  );
}

export function MenuDivider() {
  return <div role="separator" className="mx-1 my-1 h-px bg-border" />;
}

/** Small sentence-case heading for a group of menu items. */
export function MenuLabel({ children }: { children: ReactNode }) {
  return <p className="px-2.5 pb-1 pt-1.5 text-caption text-fg-subtle">{children}</p>;
}

export function MenuItem({ onClick, children, icon, danger = false, disabled = false, loading = false, demo }:
  { onClick: () => void; children: ReactNode; icon?: ReactNode; danger?: boolean; disabled?: boolean; loading?: boolean; demo?: string }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} disabled={disabled || loading} aria-busy={loading || undefined} data-demo={demo}
      className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-body-sm pointer-coarse:h-11 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45 ${danger ? 'text-error-text enabled:hover:bg-error-soft focus-visible:bg-error-soft' : 'text-fg enabled:hover:bg-surface-2 focus-visible:bg-surface-2'}`}>
      {(icon || loading) && <span className="flex text-fg-subtle">{loading ? <SpinnerIcon size={16} /> : icon}</span>}
      {children}
    </button>
  );
}
