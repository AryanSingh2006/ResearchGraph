import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_TOASTS, toast, toastDuration, useToastStore } from '../store/toastStore';
import { Toaster } from './Toast';

const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe('toast store', () => {
  it('keeps at most three, newest first', () => {
    for (let i = 1; i <= 5; i++) toast.info(`Message ${i}`);
    const shown = useToastStore.getState().toasts.map((t) => t.message);
    expect(shown).toHaveLength(MAX_TOASTS);
    expect(shown).toEqual(['Message 5', 'Message 4', 'Message 3']);
  });

  it('closes plain toasts after 4 s, toasts with an action after 8 s, and never closes errors', () => {
    expect(toastDuration({ tone: 'success' })).toBe(4000);
    expect(toastDuration({ tone: 'neutral', action: { label: 'Undo', onClick: () => {} } })).toBe(8000);
    expect(toastDuration({ tone: 'error' })).toBeNull();
  });

  it('adds the reason to an error message', () => {
    toast.error('Could not delete the node', new Error('Node not found'));
    expect(useToastStore.getState().toasts[0]).toMatchObject({ tone: 'error', message: 'Could not delete the node: Node not found' });
  });
});

describe('toaster', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('announces success politely and errors as alerts', () => {
    render(<Toaster />);
    act(() => {
      toast.success('Link copied');
      toast.error('Run failed: missing package sklearn');
    });
    expect(screen.getByRole('status')).toHaveTextContent('Link copied');
    expect(screen.getByRole('alert')).toHaveTextContent('Run failed: missing package sklearn');
    expect(screen.getByRole('region', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('closes a success toast on its own after 4 s, but an error stays', () => {
    render(<Toaster />);
    act(() => {
      toast.success('Experiment queued');
      toast.error('Could not move the nodes');
    });
    advance(4000 + 200);
    expect(screen.queryByText('Experiment queued')).not.toBeInTheDocument();
    advance(60_000);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not move the nodes');
  });

  it('pauses the timer while hovered', () => {
    render(<Toaster />);
    act(() => { toast.success('Topic created'); });
    const item = screen.getByRole('status');
    advance(3000);
    fireEvent.mouseEnter(item);
    advance(10_000);
    expect(screen.getByText('Topic created')).toBeInTheDocument();
    fireEvent.mouseLeave(item);
    advance(1000 + 200);
    expect(screen.queryByText('Topic created')).not.toBeInTheDocument();
  });

  it('runs its action once and closes', () => {
    const undo = vi.fn();
    render(<Toaster />);
    act(() => { toast.success('Deleted "Dropout paper"', { label: 'Undo', onClick: undo }); });
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    advance(200);
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('closes from its close button', () => {
    render(<Toaster />);
    act(() => { toast.error('Could not copy the link'); });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    advance(200);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
