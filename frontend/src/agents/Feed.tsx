import { useState } from 'react';
import { useActions } from '../api/agents';
import type { Action } from '../api/types';
import { ActivityIcon, ChevronDownIcon } from '../components/icons';
import { ConnectionBanner, ErrorState, LoadingRows } from '../components/states';
import { Avatar, EmptyState } from '../components/ui';
import { formatNumber, label, timeAgo } from '../lib/format';
import { useArrivals } from '../lib/motion';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { StatusBadge } from './status';

export default function Feed() {
  const { wid, live } = useWorkspaceInfo();
  const actions = useActions(wid);
  const fresh = useArrivals(actions.data?.map((a) => a.id));
  const banner = <ConnectionBanner live={live} />;
  if (actions.isLoading) return <>{banner}<LoadingRows label="Loading agent activity" /></>;
  if (actions.error && !actions.data) {
    return <>{banner}<ErrorState error={actions.error} onRetry={() => void actions.refetch()} retrying={actions.isFetching} /></>;
  }
  if (!actions.data?.length) {
    const down = live && live.state !== 'live';
    return (
      <>
        {banner}
        <EmptyState icon={<ActivityIcon size={20} />} title="No agent activity yet">
          {down
            ? 'New work shows up here once live updates reconnect.'
            : 'Give the team a task from the Agents tab, or add a paper. Each step an agent takes shows up here as it happens.'}
        </EmptyState>
      </>
    );
  }
  return (
    <>
      {banner}
      <ul className="divide-y divide-border">
        {actions.data.map((a) => <FeedItem key={a.id} action={a} fresh={fresh.has(a.id)} />)}
      </ul>
    </>
  );
}

/** The backend summary often starts with the agent's own name; the row already shows it. */
export function withoutAgentPrefix(summary: string, agentName: string) {
  const prefix = `${agentName}: `;
  if (!summary.startsWith(prefix)) return summary;
  const rest = summary.slice(prefix.length);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/**
 * Backend errors are written for the log. The ones a researcher can fix themselves get a plain sentence with the next
 * step; the raw text stays in the expanded details.
 */
export function plainError(error: string): string {
  if (/ollama/i.test(error) && /(I\/O error|connection refused|connect timed out|ConnectException|UnknownHost)/i.test(error)) {
    return 'Could not reach the local model (Ollama). Start Ollama, then give the task again.';
  }
  if (/runner/i.test(error) && /(I\/O error|connection refused|ConnectException)/i.test(error)) {
    return 'Could not reach the experiment runner. Start the runner service, then try again.';
  }
  return error;
}

export function FeedItem({ action, fresh = false }: { action: Action; fresh?: boolean }) {
  const [open, setOpen] = useState(false);
  const error = typeof action.result?.error === 'string' ? plainError(action.result.error) : null;
  const agentName = action.agentName?.trim() || 'Unknown agent';
  const summary = action.summary ? withoutAgentPrefix(action.summary, agentName) : label(action.taskType);
  const when = timeAgo(action.finishedAt ?? action.startedAt ?? action.createdAt);
  const meta = [label(action.taskType), when].filter(Boolean);
  return (
    <li className={fresh ? 'animate-arrive' : undefined}>
      <button type="button" className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        onClick={() => setOpen(!open)} aria-expanded={open}>
        <Avatar name={agentName} />
        <div className="min-w-0 flex-1">
          <div className="flex h-7 items-center justify-between gap-2">
            <span className="truncate text-label text-fg" title={agentName}>{agentName}</span>
            <span className="flex shrink-0 items-center gap-1.5">
              <StatusBadge kind="action" status={action.status} />
              <ChevronDownIcon size={14} className={`text-fg-subtle transition-transform ${open ? 'rotate-180' : ''}`} />
            </span>
          </div>
          <p className="line-clamp-3 text-body-sm text-fg-muted [overflow-wrap:anywhere]" title={summary}>{summary}</p>
          <p className="mt-1 text-caption text-fg-subtle">
            {meta.join(' · ')}
            {action.reward !== null && action.reward !== undefined && <> · reward <span className="font-mono tabular-nums" title="Score the controller gave this action, from 0 to 1">{formatNumber(action.reward, 2)}</span></>}
            {action.redirected && ' · redirected'}
          </p>
          {error && <p className="mt-2 line-clamp-4 rounded-md bg-error-soft px-2 py-1 text-caption text-error-text [overflow-wrap:anywhere]">{error}</p>}
        </div>
      </button>
      {open && (
        <pre className="mb-3 ml-14 mr-4 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-code-bg p-3 font-mono text-mono-sm text-code-fg [overflow-wrap:anywhere] animate-fade-in">
          {JSON.stringify({ payload: action.payload, result: action.result }, null, 2)}
        </pre>
      )}
    </li>
  );
}

export { LoadingRows as ListSkeleton } from '../components/states';
