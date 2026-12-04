import { useEffect, useRef } from 'react';
import { useRun } from '../api/experiments';
import { StatusBadge } from '../agents/status';
import { CheckIcon, CopyIcon } from '../components/icons';
import { ErrorState } from '../components/states';
import { Button, Skeleton } from '../components/ui';
import { formatNumber, label } from '../lib/format';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useRunLog } from '../live/useLive';
import { toast } from '../store/toastStore';

export default function RunDetail({ runId }: { runId: string }) {
  const { wid } = useWorkspaceInfo();
  const run = useRun(wid, runId);
  const active = run.data?.status === 'RUNNING' || run.data?.status === 'QUEUED';
  const live = useRunLog(wid, runId, active);
  const logRef = useRef<HTMLPreElement>(null);
  const text = active ? live.map((l) => l.line).join('\n') : run.data?.logs ?? '';
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [text]);

  if (run.isLoading) return <Skeleton className="h-40 rounded-xl" />;
  if (!run.data) {
    return (
      <div className="rounded-xl border border-border">
        <ErrorState error={run.error ?? 'This run did not come back from the server.'} onRetry={() => void run.refetch()} retrying={run.isFetching} />
      </div>
    );
  }
  const r = run.data;
  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-label text-fg">Attempt {r.attempt}</span>
        <StatusBadge kind="run" status={r.status} />
        {r.errorClass && <span className="text-caption font-medium text-error-text">{label(r.errorClass)}</span>}
      </div>
      {r.errorMessage && <p className="max-h-40 overflow-auto rounded-lg [overflow-wrap:anywhere] bg-error-soft px-3 py-2 font-mono text-mono-sm text-error-text">{r.errorMessage}</p>}
      {r.fixesUsed.length > 0 && (
        <p className="flex items-start gap-1.5 text-body-sm text-fg-muted">
          <CheckIcon size={14} className="mt-[3px] shrink-0 text-success" />
          <span><span className="font-medium text-fg">Fix applied: </span>{r.fixesUsed.map((f) => f.description).join(', ')}</span>
        </p>
      )}
      {r.metrics && (
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-x-4 gap-y-1">
          {Object.entries(r.metrics).map(([k, v]) => (
            <div key={k} className="flex min-w-0 items-baseline justify-between gap-2 border-b border-border py-1">
              <dt className="truncate font-mono text-mono-sm text-fg-subtle">{k}</dt>
              <dd className="font-mono text-mono-sm tabular-nums text-fg">{formatNumber(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-label text-fg-subtle">
            {active && <span className="h-1.5 w-1.5 animate-status-pulse rounded-full bg-running" />}
            {active ? 'Live log' : 'Log'}
          </p>
          {text && (
            <Button variant="ghost" size="xs" onClick={() => navigator.clipboard?.writeText(text).then(() => toast.success('Log copied'))}>
              <CopyIcon size={14} />Copy
            </Button>
          )}
        </div>
        <pre ref={logRef} aria-label="Run log"
          className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-code-bg p-3 font-mono text-mono-sm text-code-fg">
          {text || (active ? 'Waiting for output…' : 'No output')}
        </pre>
      </div>
    </div>
  );
}
