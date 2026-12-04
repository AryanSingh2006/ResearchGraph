import { useEffect } from 'react';
import { toast } from '../store/toastStore';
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

/** Shows what an undo or redo did, or why it could not, as a toast that offers the opposite step. */
export default function UndoNotice() {
  const notice = useUndoStore((s) => s.notice);
  const dismiss = useUndoStore((s) => s.dismiss);
  useEffect(() => {
    if (!notice) return;
    if (notice.error) {
      toast.error(notice.text);
    } else if (notice.done === 'undo') {
      toast.info(notice.text, { label: 'Redo', onClick: () => void useUndoStore.getState().redo() });
    } else if (notice.done === 'redo') {
      toast.info(notice.text, { label: 'Undo', onClick: () => void useUndoStore.getState().undo() });
    } else {
      toast.info(notice.text);
    }
    dismiss();
  }, [notice, dismiss]);
  return null;
}
