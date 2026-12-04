import { useMemo, useState } from 'react';
import { useActions } from '../api/agents';
import { useExperiment, useMemory, useStartRun, useSuggestions, useTemplates, useWhatIf } from '../api/experiments';
import type { Json, RunSummary } from '../api/types';
import { ApprovalCard } from '../agents/Approvals';
import { StatusBadge } from '../agents/status';
import { PlayIcon, RefreshIcon } from '../components/icons';
import { Badge, Button, ErrorText, Modal, SectionTitle, Skeleton, type Tone } from '../components/ui';
import { formatNumber, label, timeAgo } from '../lib/format';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useUiStore } from '../store/uiStore';
import ReproducibilityCard from './ReproducibilityCard';
import ResultCharts from './ResultCharts';
import RunDetail from './RunDetail';
import WhatIfBar from './WhatIfBar';

const outcomeTone: Record<string, Tone> = { FAILURE: 'danger', FIX: 'accent', SUCCESS: 'success' };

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
      <ErrorText error={experiment.error} />
      {x && (
        <div className="space-y-6">
          <div className="text-sm">
            {x.question && <p className="text-[15px] leading-relaxed text-fg">{x.question}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-fg-subtle">
              <Badge tone="accent">{template?.title ?? x.template ?? 'Own script'}</Badge>
              <Badge tone="neutral">{x.runs.length} runs</Badge>
              <span className="ml-1">Created {timeAgo(x.createdAt)}</span>
            </div>
            {x.plan && (
              <details className="group mt-3 rounded-lg border border-border">
                <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-fg-muted hover:text-fg">Plan</summary>
                <p className="whitespace-pre-wrap border-t border-border bg-surface-2/60 px-3 py-2.5 text-xs leading-relaxed text-fg-muted">{x.plan}</p>
              </details>
            )}
            {x.runs.length === 0 && waiting.length === 0 && (
              <p className="mt-3 flex items-center gap-2 rounded-lg bg-running-soft px-3 py-2 text-xs text-running-text">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                The Planner and EnvSetup are preparing the first run.
              </p>
            )}
          </div>

          {waiting.length > 0 && (
            <section>
              <SectionTitle>Waiting for you</SectionTitle>
              <ul className="space-y-2">{waiting.map((a) => <ApprovalCard key={a.id} action={a} />)}</ul>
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
              <ul className="space-y-2">
                {suggestions.data.map((s, i) => (
                  <li key={i} className="rounded-xl border border-border bg-surface p-3 text-sm shadow-xs">
                    <p className="leading-relaxed text-fg">{s.reason}</p>
                    <p className="mt-1 font-mono text-xs text-fg-subtle">
                      {Object.entries(s.changes).map(([k, v]) => `${k}=${formatNumber(v)}`).join(', ')}
                    </p>
                    {canEdit && template && (
                      <div className="mt-2.5 flex gap-2">
                        <Button variant="secondary" size="sm" disabled={whatIf.isPending} onClick={() => run(s.changes)}><PlayIcon size={12} />Run it</Button>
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
              <ol className="mb-3 flex flex-wrap gap-1.5">
                {x.runs.map((r, i) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setSelectedRun(r.id)} aria-pressed={shownRun === r.id}
                      className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors ${shownRun === r.id ? 'border-accent bg-accent-soft ring-2 ring-ring' : 'border-border bg-surface hover:border-border-strong'}`}>
                      <span className="font-medium tabular-nums text-fg">#{i + 1}</span>
                      <StatusBadge status={r.status} />
                      {r.fixId && <span className="text-[10px] font-medium text-accent-text">fix</span>}
                      {r.parentRunId && !r.fixId && <span className="text-[10px] text-fg-subtle">what-if</span>}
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
              <ul className="divide-y divide-border rounded-xl border border-border text-xs">
                {entries.map((m) => (
                  <li key={m.id} className="flex items-start gap-3 px-3 py-2">
                    <Badge tone={outcomeTone[m.outcome] ?? 'success'} className="w-16 justify-center">{label(m.outcome)}</Badge>
                    <span className="leading-relaxed text-fg-muted">{m.summary}</span>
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
