import { create } from 'zustand';

export type ToastTone = 'success' | 'error' | 'running' | 'neutral';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
  action?: ToastAction;
}

export interface ToastInput {
  tone?: ToastTone;
  message: string;
  action?: ToastAction;
}

interface ToastState {
  /** Newest first. */
  toasts: ToastItem[];
  show: (input: ToastInput) => number;
  dismiss: (id: number) => void;
  clear: () => void;
}

/** DESIGN.md: at most three on screen. */
export const MAX_TOASTS = 3;

let nextId = 0;

export const useToastStore = create<ToastState>()((set) => ({
  toasts: [],
  show: ({ tone = 'neutral', message, action }) => {
    const id = ++nextId;
    set((s) => ({ toasts: [{ id, tone, message, action }, ...s.toasts].slice(0, MAX_TOASTS) }));
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}));

/** Milliseconds before a toast closes itself; errors stay until closed. */
export function toastDuration(t: Pick<ToastItem, 'tone' | 'action'>): number | null {
  if (t.tone === 'error') return null;
  return t.action ? 8000 : 4000;
}

const reason = (e: unknown) => (e instanceof Error && e.message ? e.message : String(e ?? 'Something went wrong'));

/** Short helpers so callers read like the message they show. */
export const toast = {
  success: (message: string, action?: ToastAction) => useToastStore.getState().show({ tone: 'success', message, action }),
  info: (message: string, action?: ToastAction) => useToastStore.getState().show({ tone: 'neutral', message, action }),
  running: (message: string, action?: ToastAction) => useToastStore.getState().show({ tone: 'running', message, action }),
  error: (message: string, error?: unknown) =>
    useToastStore.getState().show({ tone: 'error', message: error === undefined ? message : `${message}: ${reason(error)}` }),
};
