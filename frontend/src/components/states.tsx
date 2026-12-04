import { useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import type { LiveStatus } from '../live/useLive';
import { timeAgo } from '../lib/format';
import { AlertIcon, RefreshIcon } from './icons';
import { Button, Skeleton } from './ui';

/** Plain words for a failed request: what went wrong and what the person can do about it. */
export function describeError(error: unknown): { title: string; detail: string } {
  const status = error instanceof ApiError ? error.status : undefined;
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  // the backend's own message is the most specific thing to show, unless it is the client's network fallback
  if (status === 0 || status === 502 || status === 503 || status === 504) {
    return { title: "Can't reach the server", detail: 'Check that the backend is running, then try again.' };
  }
  if (status === 401 || status === 403) {
    return { title: "You don't have access to this", detail: message || 'Ask the workspace owner for access, or sign in again.' };
  }
  if (status === 404) {
    return { title: 'This is no longer here', detail: message || 'It may have been deleted. Go back and reload the list.' };
  }
  if (status === 408 || status === 429) {
    return { title: 'The server is busy', detail: 'Wait a few seconds, then try again.' };
  }
  return { title: "Couldn't load this", detail: message || 'Something went wrong on the server. Try again.' };
}

/** Replaces a region that failed to load. The retry keeps the region in place instead of reloading the page. */
export function ErrorState({ error, onRetry, retrying = false, className = '' }:
  { error: unknown; onRetry?: () => void; retrying?: boolean; className?: string }) {
  if (!error) return null;
  const { title, detail } = describeError(error);
  return (
    <div role="alert" className={`flex flex-col items-center px-6 py-10 text-center animate-fade-in ${className}`}>
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-error-soft text-error">
        <AlertIcon size={20} />
      </div>
      <p className="text-title-sm text-fg">{title}</p>
      <p className="mt-1 max-w-[40ch] text-pretty text-body-sm text-fg-subtle [overflow-wrap:anywhere]">{detail}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-4" loading={retrying} onClick={onRetry}>
          {!retrying && <RefreshIcon size={14} />}
          Try again
        </Button>
      )}
    </div>
  );
}

/** True once `active` has stayed true for `ms`, so a slow request can say so instead of shimmering forever. */
export function useSlow(active: boolean, ms = 4000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!active) return;
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [active, ms]);
  return slow;
}

/** Skeleton rows shaped like feed and agent rows, with a note when the wait gets long. */
export function LoadingRows({ rows = 4, label = 'Loading', slowAfter = 4000 }: { rows?: number; label?: string; slowAfter?: number }) {
  const slow = useSlow(true, slowAfter);
  return (
    <div role="status" aria-label={label} className="space-y-4 p-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="h-7 w-7 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-5/6" />
          </div>
        </div>
      ))}
      <p aria-live="polite" className="min-h-4 text-caption text-fg-subtle">
        {slow ? 'Still loading. The server is slow to answer.' : ''}
      </p>
    </div>
  );
}

/** Tells the reader that the feed has stopped moving, why, and since when. Renders nothing while live. */
export function ConnectionBanner({ live }: { live?: LiveStatus }) {
  // the first connect is shown by the header badge only; a banner there would flash on every page load
  if (!live || live.state === 'live' || (live.state === 'connecting' && !live.browserOffline)) return null;
  const since = live.lastUpdateAt ? timeAgo(new Date(live.lastUpdateAt).toISOString()) : null;
  const text = live.browserOffline
    ? 'You are offline. The feed catches up when the network is back.'
    : 'Live updates paused. Reconnecting…';
  return (
    <div role="status" className="flex items-start gap-2 border-b border-border bg-warning-soft px-4 py-2 text-caption text-warning-text">
      <span aria-hidden="true" className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
      <span className="min-w-0">
        {text}
        {since && live.state === 'offline' && <span className="text-fg-subtle"> Last update {since}.</span>}
      </span>
    </div>
  );
}
