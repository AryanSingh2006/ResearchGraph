import { type FormEvent, useState } from 'react';
import { type AgentCommand, useAgentCommand, useAgents, useSubmitTask } from '../api/agents';
import type { Agent, TaskType } from '../api/types';
import { PlayIcon } from '../components/icons';
import { Avatar, Button, ErrorText, Field, Select } from '../components/ui';
import { ListSkeleton } from './Feed';
import { formatNumber, label } from '../lib/format';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useUiStore } from '../store/uiStore';
import { StatusBadge } from './status';

/** Tasks a user starts by hand; experiment tasks are started from the Experiments tab. */
const MANUAL_TASKS: TaskType[] = ['SUMMARISE', 'CLUSTER', 'SUGGEST_LINKS', 'FIND_SOURCES'];

export default function AgentList() {
  const { wid, canEdit } = useWorkspaceInfo();
  const agents = useAgents(wid);
  if (agents.isLoading) return <ListSkeleton rows={3} />;
  return (
    <div className="space-y-3 p-4">
      {canEdit && <RunTaskForm />}
      <ErrorText error={agents.error} />
      <ul className="space-y-2">
        {agents.data?.map((a) => <AgentCard key={a.id} agent={a} />)}
      </ul>
    </div>
  );
}

function AgentCard({ agent }: { agent: Agent }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const command = useAgentCommand(wid);
  const commands: AgentCommand[] = agent.state === 'RETIRED' ? ['restore']
    : agent.state === 'PAUSED' ? ['resume', 'retire'] : ['pause', 'retire'];
  return (
    <li className={`rounded-xl border border-border bg-surface p-3.5 text-sm shadow-xs transition-opacity ${agent.state === 'RETIRED' ? 'opacity-60' : ''}`}>
      <div className="flex items-center gap-2.5">
        <Avatar name={agent.name} className="h-8 w-8" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium text-fg">{agent.name}</span>
            <StatusBadge status={agent.state} />
          </div>
          <p className="truncate text-xs text-fg-subtle">{label(agent.role)}{agent.specialty && `, specialist for ${label(agent.specialty)}`}</p>
        </div>
      </div>
      <p className="mt-2.5 flex flex-wrap gap-x-3 text-xs text-fg-subtle">
        <span>Score <span className="font-medium tabular-nums text-fg">{formatNumber(agent.score, 2)}</span></span>
        <span>{agent.ratedActions} rated</span>
        {agent.openActions > 0 && <span className="text-running-text">{agent.openActions} open</span>}
      </p>
      <div className="mt-2.5 space-y-1.5">
        {agent.taskScores.map((s) => (
          <div key={s.taskType} className="flex items-center gap-2 text-[11px]">
            <span className="w-32 truncate text-fg-muted">{label(s.taskType)}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3" role="meter" aria-label={`${agent.name} ${label(s.taskType)} score`}
              aria-valuemin={0} aria-valuemax={1} aria-valuenow={s.score}>
              <div className="h-1.5 rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.round(s.score * 100)}%` }} />
            </div>
            <span className="w-8 text-right tabular-nums text-fg-subtle">{formatNumber(s.score, 2)}</span>
          </div>
        ))}
      </div>
      {canEdit && (
        <div className="mt-3 flex gap-2 border-t border-border pt-3">
          {commands.map((c) => (
            <Button key={c} variant="secondary" size="xs" disabled={command.isPending}
              onClick={() => command.mutate({ id: agent.id, command: c })}>{label(c)}</Button>
          ))}
        </div>
      )}
      <ErrorText error={command.error} />
    </li>
  );
}

function RunTaskForm() {
  const { wid } = useWorkspaceInfo();
  const submit = useSubmitTask(wid);
  const selection = useUiStore((s) => s.selection);
  const [taskType, setTaskType] = useState<TaskType>('CLUSTER');
  const needsNode = taskType === 'SUMMARISE';
  // one node open in the drawer should not shrink a whole-map task like CLUSTER to that node
  const scoped = selection.length > 0 && (needsNode || selection.length > 1);

  const run = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate({ taskType, nodeIds: scoped ? selection : undefined },
      { onSuccess: () => useUiStore.getState().setPanelTab('feed') });
  };

  return (
    <form className="rounded-xl border border-border bg-surface-2/60 p-3.5" onSubmit={run}>
      <Field label="Give the team a task">
        <div className="flex gap-2">
          <Select value={taskType} onChange={(e) => setTaskType(e.target.value as TaskType)}>
            {MANUAL_TASKS.map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </Select>
          <Button type="submit" disabled={needsNode && selection.length === 0} loading={submit.isPending}><PlayIcon size={13} />Run</Button>
        </div>
      </Field>
      {needsNode && selection.length === 0 && <p className="mt-1.5 text-xs text-fg-subtle">Select one or more nodes on the map first.</p>}
      {scoped && <p className="mt-1.5 text-xs text-fg-subtle">Runs on the {selection.length} selected node{selection.length > 1 ? 's' : ''}.</p>}
      <ErrorText error={submit.error} />
    </form>
  );
}
