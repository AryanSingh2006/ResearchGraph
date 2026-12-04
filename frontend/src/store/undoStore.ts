import { create } from 'zustand';

/** One step that Ctrl + Z can take back and Ctrl + Shift + Z (or Ctrl + Y) can do again. */
export interface UndoEntry {
  label: string;
  /** Puts things back the way they were before the step. */
  undo: () => Promise<unknown>;
  /** Does the step again after an undo. */
  redo: () => Promise<unknown>;
}

export interface UndoNotice {
  id: number;
  text: string;
  error: boolean;
  /** Which step just went through, so the notice can offer the opposite one. */
  done?: 'undo' | 'redo';
}

interface UndoState {
  past: UndoEntry[];
  /** Steps that were undone, newest last; any new change clears them. */
  future: UndoEntry[];
  busy: boolean;
  notice: UndoNotice | null;
  /**
   * A deleted node or link that was brought back gets a new id. Older steps still name the old one, so they look it up
   * here first.
   */
  aliases: Record<string, string>;
  push: (entry: UndoEntry) => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  alias: (from: string, to: string) => void;
  dismiss: () => void;
  clear: () => void;
}

const LIMIT = 50;
let noticeId = 0;
const notice = (text: string, error = false, done?: 'undo' | 'redo'): UndoNotice => ({ id: ++noticeId, text, error, done });
const reason = (e: unknown) => (e instanceof Error && e.message ? `: ${e.message}` : '');
// presses made while an undo or redo is still running wait their turn instead of getting lost
let queue: Promise<void> = Promise.resolve();
const inTurn = (step: () => Promise<void>) => (queue = queue.then(step, step));

export const useUndoStore = create<UndoState>()((set, get) => ({
  past: [],
  future: [],
  busy: false,
  notice: null,
  aliases: {},
  push: (entry) => set((s) => ({ past: [...s.past, entry].slice(-LIMIT), future: [] })),
  undo: () => inTurn(async () => {
    const { past } = get();
    const entry = past[past.length - 1];
    if (!entry) {
      set({ notice: notice('Nothing to undo') });
      return;
    }
    set({ past: past.slice(0, -1), busy: true });
    try {
      await entry.undo();
      set((s) => ({ future: [...s.future, entry], notice: notice(`Undone: ${entry.label}`, false, 'undo') }));
    } catch (e) {
      set({ notice: notice(`Could not undo ${entry.label}${reason(e)}`, true) });
    } finally {
      set({ busy: false });
    }
  }),
  redo: () => inTurn(async () => {
    const { future } = get();
    const entry = future[future.length - 1];
    if (!entry) {
      set({ notice: notice('Nothing to redo') });
      return;
    }
    set({ future: future.slice(0, -1), busy: true });
    try {
      await entry.redo();
      set((s) => ({ past: [...s.past, entry].slice(-LIMIT), notice: notice(`Redone: ${entry.label}`, false, 'redo') }));
    } catch (e) {
      set({ notice: notice(`Could not redo ${entry.label}${reason(e)}`, true) });
    } finally {
      set({ busy: false });
    }
  }),
  alias: (from, to) => set((s) => ({ aliases: { ...s.aliases, [from]: to } })),
  dismiss: () => set({ notice: null }),
  clear: () => set({ past: [], future: [], busy: false, notice: null, aliases: {} }),
}));

/** The current id of a node or link, following any undo or redo that brought it back under a new id. */
export function currentId(id: string): string {
  const { aliases } = useUndoStore.getState();
  let at = id;
  for (let i = 0; i < 20 && aliases[at]; i++) at = aliases[at];
  return at;
}

export interface PendingUndo<T> {
  /** The change went through; `result` is what undo and redo need from it. */
  done: (result: T) => void;
  /** The change failed, so there is nothing to undo. */
  failed: () => void;
}

/**
 * Records a step as soon as the change starts, so Ctrl + Z right after a drop already finds it. An undo pressed while
 * the change is still on its way waits for it first, so the two requests cannot overtake each other.
 */
export function recordUndo<T = void>(
  label: string,
  undo: (result: T) => Promise<unknown>,
  redo: (result: T) => Promise<unknown>,
): PendingUndo<T> {
  let settle!: (outcome: { ok: true; result: T } | { ok: false }) => void;
  const outcome = new Promise<{ ok: true; result: T } | { ok: false }>((resolve) => { settle = resolve; });
  const entry: UndoEntry = {
    label,
    undo: async () => {
      const o = await outcome;
      if (o.ok) await undo(o.result);
    },
    redo: async () => {
      const o = await outcome;
      if (o.ok) await redo(o.result);
    },
  };
  useUndoStore.getState().push(entry);
  return {
    done: (result) => settle({ ok: true, result }),
    failed: () => {
      useUndoStore.setState((s) => ({ past: s.past.filter((e) => e !== entry) }));
      settle({ ok: false });
    },
  };
}
