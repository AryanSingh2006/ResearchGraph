import { useState } from 'react';
import { useExperiments } from '../api/experiments';
import { StatusBadge } from '../agents/status';
import { ChevronRightIcon, FlaskIcon, PlusIcon } from '../components/icons';
import { Badge, Button, EmptyState, ErrorText, Skeleton } from '../components/ui';
import { timeAgo } from '../lib/format';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useUiStore } from '../store/uiStore';
import CreateExperimentDialog from './CreateExperimentDialog';

export default function ExperimentList() {
  const { wid, canEdit } = useWorkspaceInfo();
  const experiments = useExperiments(wid);
  const open = useUiStore((s) => s.openExperiment);
  const [creating, setCreating] = useState(false);
  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] text-fg-subtle">
          {experiments.data ? `${experiments.data.length} experiment${experiments.data.length === 1 ? '' : 's'}` : 'Experiments'}
        </p>
        {canEdit && <Button size="sm" onClick={() => setCreating(true)}><PlusIcon size={14} />New experiment</Button>}
      </div>
      {experiments.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
      <ErrorText error={experiments.error} />
      {experiments.data?.length === 0 && (
        <EmptyState icon={<FlaskIcon size={20} />} title="No experiments yet">
          Create one, or load the Dropout sample from the More menu.
        </EmptyState>
      )}
      <ul className="space-y-2">
        {experiments.data?.map((x) => (
          <li key={x.id}>
            <button type="button" onClick={() => open(x.id)}
              className="group w-full rounded-xl border border-border bg-surface p-3.5 text-left text-sm shadow-xs transition-all duration-150 hover:-translate-y-px hover:border-border-strong hover:shadow-card">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-fg">{x.title}</span>
                {x.latestStatus ? <StatusBadge status={x.latestStatus} /> : <Badge tone="neutral" dot>planning</Badge>}
              </div>
              {x.question && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-fg-muted">{x.question}</p>}
              <p className="mt-2 flex items-center gap-1 text-[11px] text-fg-subtle">
                {x.runs} runs · {x.template ?? 'own script'} · {timeAgo(x.createdAt)}
                <ChevronRightIcon size={13} className="ml-auto transition-transform group-hover:translate-x-0.5" />
              </p>
            </button>
          </li>
        ))}
      </ul>
      {creating && <CreateExperimentDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
