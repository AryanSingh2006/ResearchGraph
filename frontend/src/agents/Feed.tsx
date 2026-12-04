import { useState } from 'react';
import { useActions } from '../api/agents';
import type { Action } from '../api/types';
import { ActivityIcon, ChevronDownIcon } from '../components/icons';
import { Avatar, EmptyState, ErrorText, Skeleton } from '../components/ui';
import { formatNumber, label, timeAgo } from '../lib/format';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { StatusBadge } from './status';

export default function Feed() {
  const { wid } = useWorkspaceInfo();
  const actions = useActions(wid);
  if (actions.isLoading) return <ListSkeleton />;
  if (actions.error) return <div className="p-4"><ErrorText error={actions.error} /></div>;
  if (!actions.data?.length) {
    return (
      <EmptyState icon={<ActivityIcon size={20} />} title="No agent activity yet">
        Nothing yet. Agent work shows up here live.
      </EmptyState>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {actions.data.map((a) => <FeedItem key={a.id} action={a} />)}
    </ul>
  );
}

export function FeedItem({ action }: { action: Action }) {
  const [open, setOpen] = useState(false);
  const error = typeof action.result?.error === 'string' ? action.result.error : null;
  return (
    <li className="text-sm">
      <button type="button" className="group flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2/70" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Avatar name={action.agentName} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium text-fg">{action.agentName}</span>
            <span className="flex shrink-0 items-center gap-1">
              <StatusBadge status={action.status} />
              <ChevronDownIcon size={14} className={`text-fg-faint transition-transform ${open ? 'rotate-180' : ''}`} />
            </span>
          </div>
          <p className="mt-0.5 text-[13px] leading-relaxed text-fg-muted">{action.summary ?? label(action.taskType)}</p>
          <p className="mt-1 text-[11px] text-fg-subtle">
            {label(action.taskType)} · {timeAgo(action.finishedAt ?? action.startedAt ?? action.createdAt)}
            {action.reward !== null && ` · reward ${formatNumber(action.reward, 2)}`}
            {action.redirected && ' · redirected'}
          </p>
          {error && <p className="mt-1.5 rounded-md bg-danger-soft px-2 py-1 text-xs text-danger-text">{error}</p>}
        </div>
      </button>
      {open && (
        <pre className="mx-4 mb-3 ml-14 max-h-64 overflow-auto rounded-lg border border-border bg-surface-2 p-2.5 font-mono text-[11px] leading-relaxed text-fg-muted animate-fade-in">
          {JSON.stringify({ payload: action.payload, result: action.result }, null, 2)}
        </pre>
      )}
    </li>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-4 p-4" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="h-7 w-7 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-5/6" />
          </div>
        </div>
      ))}
    </div>
  );
}
