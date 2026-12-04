import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StatusBadge } from '../agents/status';
import { ApiError } from '../api/client';
import { ConnectionBanner, describeError, ErrorState, LoadingRows } from './states';

describe('describeError', () => {
  it.each([
    [new ApiError('The server cannot be reached. Is the backend running?', 0), "Can't reach the server"],
    [new ApiError('Bad gateway', 502), "Can't reach the server"],
    [new ApiError('Forbidden', 403), "You don't have access to this"],
    [new ApiError('Run not found', 404), 'This is no longer here'],
    [new ApiError('Slow down', 429), 'The server is busy'],
    [new ApiError('Query failed', 500), "Couldn't load this"],
    [new Error('boom'), "Couldn't load this"],
  ])('%s gives "%s"', (error, title) => {
    expect(describeError(error).title).toBe(title);
  });

  it('keeps the server message when it says more than the default', () => {
    expect(describeError(new ApiError('Run not found', 404)).detail).toBe('Run not found');
    expect(describeError(new ApiError('Query failed', 500)).detail).toBe('Query failed');
    // the network fallback is replaced with a next step
    expect(describeError(new ApiError('The server cannot be reached. Is the backend running?', 0)).detail)
      .toMatch(/backend is running/);
  });
});

describe('ErrorState', () => {
  it('renders nothing without an error', () => {
    const { container } = render(<ErrorState error={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is an alert with a retry that calls back', async () => {
    const retry = vi.fn();
    render(<ErrorState error={new ApiError('Bad gateway', 503)} onRetry={retry} />);
    expect(screen.getByRole('alert')).toHaveTextContent("Can't reach the server");
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('disables the retry while it runs', () => {
    render(<ErrorState error="x" onRetry={() => {}} retrying />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled();
  });
});

describe('LoadingRows', () => {
  afterEach(() => vi.useRealTimers());

  it('says the server is slow only after the wait gets long', () => {
    vi.useFakeTimers();
    render(<LoadingRows label="Loading agents" slowAfter={4000} />);
    expect(screen.getByRole('status', { name: 'Loading agents' })).toBeInTheDocument();
    expect(screen.queryByText(/slow to answer/)).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByText(/slow to answer/)).toBeInTheDocument();
  });
});

describe('ConnectionBanner', () => {
  const base = { browserOffline: false, lastUpdateAt: null };

  it('is hidden while live and outside a workspace', () => {
    const { container, rerender } = render(<ConnectionBanner live={{ ...base, state: 'live' }} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ConnectionBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says the feed is paused and since when', () => {
    render(<ConnectionBanner live={{ ...base, state: 'offline', lastUpdateAt: Date.now() - 120_000 }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Live updates paused. Reconnecting…');
    expect(screen.getByRole('status')).toHaveTextContent('Last update 2m ago');
  });

  it('blames the network, not the server, when the browser is offline', () => {
    render(<ConnectionBanner live={{ ...base, state: 'offline', browserOffline: true }} />);
    expect(screen.getByRole('status')).toHaveTextContent('You are offline');
  });

  it('leaves the first connect to the header badge, so nothing flashes on load', () => {
    const { container } = render(<ConnectionBanner live={{ ...base, state: 'connecting' }} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('StatusBadge', () => {
  it('draws the marker the status map asks for', () => {
    const { container, rerender } = render(<StatusBadge kind="run" status="QUEUED" />);
    expect(screen.getByText('Queued')).toBeInTheDocument();
    expect(container.querySelector('[data-marker="hollow"]')).not.toBeNull();
    rerender(<StatusBadge kind="agent" status="RUNNING" />);
    expect(screen.getByText('Working')).toBeInTheDocument();
    expect(container.querySelector('[data-marker="pulse"]')).not.toBeNull();
    rerender(<StatusBadge kind="agent" status="RETIRED" />);
    expect(container.querySelector('[data-marker]')).toBeNull();
    rerender(<StatusBadge kind="action" status="FAILED" />);
    expect(container.firstElementChild).toHaveAttribute('data-tone', 'error');
  });
});
