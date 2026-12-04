import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '../components/Toast';
import { useUndoStore } from '../store/undoStore';
import UndoNotice from './UndoNotice';

function show() {
  render(<><UndoNotice /><Toaster /></>);
}

describe('undo notice', () => {
  beforeEach(() => useUndoStore.getState().clear());

  it('says what an undo did in a toast that offers redo', async () => {
    const redo = vi.fn(() => Promise.resolve());
    useUndoStore.getState().push({ label: 'move', undo: () => Promise.resolve(), redo });
    show();
    await act(() => useUndoStore.getState().undo());
    const told = screen.getByRole('status');
    expect(told).toHaveTextContent('Undone: move');
    expect(useUndoStore.getState().notice).toBeNull();
    await userEvent.click(within(told).getByRole('button', { name: 'Redo' }));
    expect(redo).toHaveBeenCalledOnce();
  });

  it('shows a failed undo as an error that stays', async () => {
    useUndoStore.getState().push({ label: 'move', undo: () => Promise.reject(new Error('Node not found')), redo: () => Promise.resolve() });
    show();
    await act(() => useUndoStore.getState().undo());
    expect(screen.getByRole('alert')).toHaveTextContent('Could not undo move: Node not found');
  });
});
