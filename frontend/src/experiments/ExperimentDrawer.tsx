import { useMemo, useState } from 'react';
import { useActions } from '../api/agents';
import { useExperiment, useMemory, useStartRun, useSuggestions, useTemplates, useWhatIf } from '../api/experiments';
import type { Json, RunSummary } from '../api/types';
import { ApprovalCard } from '../agents/Approvals';
import { StatusBadge } from '../agents/status';
import { PlayIcon, RefreshIcon } from '../components/icons';
import { ErrorState } from '../components/states';
import { Badge, Button, ErrorText, Modal, SectionTitle, Skeleton, type Tone } from '../components/ui';
import { formatNumber, label, timeAgo } from '../lib/format';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useUiStore } from '../store/uiStore';
import ReproducibilityCard from './ReproducibilityCard';
import ResultCharts from './ResultCharts';
import RunDetail from './RunDetail';
import WhatIfBar from './WhatIfBar';

const outcomeTone: Record<string, Tone> = { FAILURE: 'error', FIX: 'neutral', SUCCESS: 'success' };

export default function ExperimentDrawer({ experimentId }: { experimentId: string }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const close = () => useUiStore.getState().openExperiment(null);
  const experiment = useExperiment(wid, experimentId);
  const templates = useTemplates();
  const actions = useActions(wid);
  const memory = useMemory(wid);
  const whatIf = useWhatIf(wid);
  const startRun = useStartRun(wid);
  const x = experiment.data;
  const hasSuccess = !!x?.runs.some((r) => r.status === 'SUCCEEDED');
  const suggestions = useSuggestions(wid, experimentId, hasSuccess);
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const [preset, setPreset] = useState<{ values: Json; n: number } | null>(null);

  const template = templates.data?.find((t) => t.name === x?.template);
  const latest: RunSummary | undefined = x?.runs[x.runs.length - 1];
  const shownRun = selectedRun ?? latest?.id ?? null;
  const base = useMemo(() => {
    const lastGood = [...(x?.runs ?? [])].reverse().find((r) => r.status === 'SUCCEEDED');
    return (lastGood?.params ?? x?.params ?? {}) as Json;
  }, [x]);
  const runIds = new Set(x?.runs.map((r) => r.id));
  const waiting = actions.data?.filter((a) => a.status === 'WAITING_APPROVAL' && a.payload?.experimentId === experimentId) ?? [];
  const entries = memory.data?.filter((m) => m.runId && runIds.has(m.runId)) ?? [];

  const run = (params: Json) => whatIf.mutate({ xid: experimentId, params }, {
    onSuccess: (started) => setSelectedRun(started.runId),
  });

  return (
    <Modal title={x?.title ?? 'Experiment'} onClose={close} wide>
      {experiment.isLoading && (
        <div className="space-y-3"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div>
      )}
      {experiment.error && !x && (
        <ErrorState error={experiment.error} onRetry={() => void experiment.refetch()} retrying={experiment.isFetching} />
      )}
      {x && (
        <div className="space-y-6">
          <header>
            {x.question && <p className="max-w-[72ch] text-balance text-body text-fg [overflow-wrap:anywhere]">{x.question}</p>}
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-fg-subtle">
              <StatusBadge kind="run" status={latest?.status ?? 'PLANNING'} />
              <span className="text-pretty">
                {template?.title ?? x.template ?? 'Own script'} · {x.runs.length} run{x.runs.length === 1 ? '' : 's'} · Created {timeAgo(x.createdAt)}
              </span>
            </p>
            {x.plan && (
              <details className="mt-4 rounded-lg border border-border">
                <summary className="cursor-pointer select-none px-3 py-2 text-label text-fg-muted hover:text-fg">Plan</summary>
                <p className="max-w-[72ch] whitespace-pre-wrap border-t border-border px-3 py-2.5 text-body-sm text-fg-muted">{x.plan}</p>
              </details>
            )}
            {x.runs.length === 0 && waiting.length === 0 && (
              <p className="mt-4 flex items-center gap-2 rounded-lg bg-running-soft px-3 py-2 text-body-sm text-running-text">
                <span className="h-1.5 w-1.5 animate-status-pulse rounded-full bg-current" />
                The Planner and EnvSetup are preparing the first run.
              </p>
            )}
          </header>

          {waiting.length > 0 && (
            <section>
              <SectionTitle>Waiting for you</SectionTitle>
              <ul className="divide-y divide-border rounded-xl border border-border">{waiting.map((a) => <ApprovalCard key={a.id} action={a} />)}</ul>
            </section>
          )}

          <ReproducibilityCard card={x.card} />
          <ResultCharts card={x.card} runs={x.runs} />

          {canEdit && template && hasSuccess && (
            <WhatIfBar
              key={`${base === x.params}-${preset?.n ?? 0}-${JSON.stringify(base)}`}
              specs={template.params}
              base={base}
              preset={preset?.values}
              busy={whatIf.isPending}
              error={whatIf.error}
              onRun={run}
            />
          )}
          {canEdit && x.runs.length > 0 && !hasSuccess && latest?.status === 'FAILED' && (
            <div>
              <Button variant="secondary" size="sm" loading={startRun.isPending}
                onClick={() => startRun.mutate({ xid: experimentId }, { onSuccess: (s) => setSelectedRun(s.runId) })}>
                {!startRun.isPending && <RefreshIcon size={14} />}
                Start a new run
              </Button>
              <ErrorText error={startRun.error} />
            </div>
          )}

          {hasSuccess && suggestions.data && suggestions.data.length > 0 && (
            <section>
              <SectionTitle>Suggested next experiments</SectionTitle>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {suggestions.data.map((s, i) => (
                  <li key={i} className="px-4 py-3">
                    <p className="max-w-[72ch] text-body-sm text-fg">{s.reason}</p>
                    <p className="mt-1 font-mono text-mono-sm text-fg-subtle">
                      {Object.entries(s.changes).map(([k, v]) => `${k}=${formatNumber(v)}`).join(', ')}
                    </p>
                    {canEdit && template && (
                      <div className="mt-3 flex gap-2">
                        <Button variant="secondary" size="sm" disabled={whatIf.isPending} onClick={() => run(s.changes)}><PlayIcon size={14} />Run it</Button>
                        <Button variant="ghost" size="sm" onClick={() => setPreset({ values: s.changes, n: (preset?.n ?? 0) + 1 })}>
                          Edit first
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {x.runs.length > 0 && (
            <section>
              <SectionTitle>Runs</SectionTitle>
              <ol className="mb-3 flex flex-wrap gap-2">
                {x.runs.map((r, i) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setSelectedRun(r.id)} aria-pressed={shownRun === r.id}
                      className={`flex h-8 items-center gap-2 rounded-md border px-2.5 text-caption transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${shownRun === r.id ? 'border-accent bg-accent-soft' : 'border-border bg-surface hover:border-border-strong'}`}>
                      <span className="font-mono text-mono-sm tabular-nums text-fg">#{i + 1}</span>
                      <StatusBadge kind="run" status={r.status} />
                      {r.fixId && <span className="text-fg-muted">fix</span>}
                      {r.parentRunId && !r.fixId && <span className="text-fg-subtle">what-if</span>}
                    </button>
                  </li>
                ))}
              </ol>
              {shownRun && <RunDetail key={shownRun} runId={shownRun} />}
            </section>
          )}

          {entries.length > 0 && (
            <section>
              <SectionTitle>Memory</SectionTitle>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {entries.map((m) => (
                  <li key={m.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-3 px-4 py-3">
                    <Badge tone={outcomeTone[m.outcome] ?? 'success'} className="justify-center">{label(m.outcome)}</Badge>
                    <span className="max-w-[72ch] break-words text-body-sm text-fg-muted">{m.summary}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
