import { useState } from 'react';
import { useExperiments } from '../api/experiments';
import { StatusBadge } from '../agents/status';
import { ChevronRightIcon, FlaskIcon, PlusIcon } from '../components/icons';
import { ErrorState, useSlow } from '../components/states';
import { Button, EmptyState, Skeleton } from '../components/ui';
import { timeAgo } from '../lib/format';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useUiStore } from '../store/uiStore';
import CreateExperimentDialog from './CreateExperimentDialog';

export default function ExperimentList() {
  const { wid, canEdit } = useWorkspaceInfo();
  const experiments = useExperiments(wid);
  const open = useUiStore((s) => s.openExperiment);
  const [creating, setCreating] = useState(false);
  const count = experiments.data?.length;
  return (
    <div>
      {/* with no experiments the empty state says it all and carries the button */}
      {count !== 0 && <div className="flex h-14 items-center justify-between gap-2 border-b border-border px-4">
        <p className="text-label text-fg-subtle">
          {count !== undefined ? `${count} experiment${count === 1 ? '' : 's'}` : 'Experiments'}
        </p>
        {canEdit && <Button size="sm" onClick={() => setCreating(true)}><PlusIcon size={14} />New experiment</Button>}
      </div>}
      {experiments.isLoading && <ExperimentSkeleton />}
      {experiments.error && !experiments.data && (
        <ErrorState error={experiments.error} onRetry={() => void experiments.refetch()} retrying={experiments.isFetching} />
      )}
      {count === 0 && (
        <EmptyState icon={<FlaskIcon size={20} />} title="No experiments yet"
          action={canEdit && <Button size="sm" onClick={() => setCreating(true)}><PlusIcon size={14} />New experiment</Button>}>
          Turn a paper or question into an experiment. The agents plan it, run it on this laptop and compare the result with the paper.
        </EmptyState>
      )}
      <ul className="divide-y divide-border">
        {experiments.data?.map((x) => (
          <li key={x.id}>
            <button type="button" data-demo="experiment-row" onClick={() => open(x.id)}
              className="group flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
              <div className="min-w-0 flex-1">
                <div className="flex min-h-5 items-center justify-between gap-2">
                  <span className="truncate text-node-title text-fg" title={x.title || undefined}>{x.title || 'Untitled experiment'}</span>
                  <StatusBadge kind="run" status={x.latestStatus ?? 'PLANNING'} />
                </div>
                {x.question && <p className="mt-1 line-clamp-2 text-body-sm text-fg-muted [overflow-wrap:anywhere]" title={x.question}>{x.question}</p>}
                <p className="mt-1 flex items-center gap-1 text-caption text-fg-subtle">
                  <span className="min-w-0 truncate">
                    {[`${x.runs} run${x.runs === 1 ? '' : 's'}`, x.template ?? 'Own script', timeAgo(x.createdAt)].filter(Boolean).join(' · ')}
                  </span>
                  <ChevronRightIcon size={14} className="ml-auto shrink-0 transition-transform group-hover:translate-x-0.5" />
                </p>
              </div>
            </button>
          </li>
        ))}
      </ul>
      {creating && <CreateExperimentDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function ExperimentSkeleton() {
  const slow = useSlow(true);
  return (
    <div role="status" aria-label="Loading experiments" className="space-y-4 p-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2">
          <div className="flex justify-between gap-3"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-5 w-16 rounded-full" /></div>
          <Skeleton className="h-3 w-5/6" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
      <p aria-live="polite" className="min-h-4 text-caption text-fg-subtle">{slow ? 'Still loading. The server is slow to answer.' : ''}</p>
    </div>
  );
}
