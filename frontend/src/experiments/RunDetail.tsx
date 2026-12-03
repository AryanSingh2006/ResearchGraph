import { useEffect, useRef } from 'react';
import { useRun } from '../api/experiments';
import { StatusBadge } from '../agents/status';
import { ErrorText, Skeleton } from '../components/ui';
import { formatNumber, label } from '../lib/format';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useRunLog } from '../live/useLive';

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
  if (run.error || !run.data) return <ErrorText error={run.error} />;
  const r = run.data;
  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-surface p-3.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-fg">Attempt {r.attempt}</span>
        <StatusBadge status={r.status} />
        {r.errorClass && <span className="text-xs font-medium text-danger-text">{label(r.errorClass)}</span>}
      </div>
      {r.errorMessage && <p className="rounded-lg border border-danger/20 bg-danger-soft px-2.5 py-2 font-mono text-xs text-danger-text">{r.errorMessage}</p>}
      {r.fixesUsed.length > 0 && (
        <p className="text-xs text-fg-muted"><span className="font-medium text-accent-text">Fix applied: </span>{r.fixesUsed.map((f) => f.description).join(', ')}</p>
      )}
      {r.metrics && (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(r.metrics).map(([k, v]) => (
            <span key={k} className="rounded-md bg-surface-2 px-2 py-1 font-mono text-[11px] text-fg-muted ring-1 ring-inset ring-border">
              {k}=<span className="text-fg">{formatNumber(v)}</span>
            </span>
          ))}
        </div>
      )}
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-subtle">
          {active && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" />}
          {active ? 'Live log' : 'Log'}
        </p>
        <pre ref={logRef} aria-label="Run log"
          className="max-h-72 overflow-auto rounded-lg border border-black/20 bg-code-bg p-3 font-mono text-[11px] leading-relaxed text-code-fg">
          {text || (active ? 'Waiting for output...' : 'No output')}
        </pre>
      </div>
    </div>
  );
}
