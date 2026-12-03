import { useEffect } from 'react';
import { useUndoStore } from '../store/undoStore';

const editable = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"]');

/**
 * Ctrl / Cmd + Z undoes, Ctrl / Cmd + Shift + Z or Ctrl + Y redoes, anywhere on the workspace page except while
 * typing, where they keep working on the text.
 */
export function useUndoShortcut(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || editable(e.target)) return;
      const key = e.key.toLowerCase();
      const redo = (key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey);
      if (!redo && !(key === 'z' && !e.shiftKey)) return;
      e.preventDefault();
      const store = useUndoStore.getState();
      void (redo ? store.redo() : store.undo());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

/** A short line saying what an undo did, or why it could not. */
export default function UndoNotice() {
  const notice = useUndoStore((s) => s.notice);
  const dismiss = useUndoStore((s) => s.dismiss);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(dismiss, notice.error ? 5000 : 2200);
    return () => clearTimeout(timer);
  }, [notice, dismiss]);
  if (!notice) return null;
  return (
    <div key={notice.id} role="status"
      className={`pointer-events-none absolute bottom-12 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-lg border bg-elevated px-3 py-1.5 text-xs font-medium shadow-pop animate-pop-in ${notice.error ? 'border-danger/40 text-danger-text' : 'border-border text-fg'}`}>
      {notice.text}
    </div>
  );
}
