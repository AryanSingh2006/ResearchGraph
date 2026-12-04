import { type FormEvent, useState } from 'react';
import { type AgentCommand, useAgentCommand, useAgents, useSubmitTask } from '../api/agents';
import type { Agent, TaskType } from '../api/types';
import { AgentsIcon, PlayIcon } from '../components/icons';
import { ErrorState, LoadingRows } from '../components/states';
import { Avatar, Button, EmptyState, ErrorText, Field, Select } from '../components/ui';
import { formatNumber, label } from '../lib/format';
import { statusStyle } from '../lib/status';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useUiStore } from '../store/uiStore';
import { StatusBadge } from './status';

/** Tasks a user starts by hand; experiment tasks are started from the Experiments tab. */
const MANUAL_TASKS: TaskType[] = ['SUMMARISE', 'CLUSTER', 'SUGGEST_LINKS', 'FIND_SOURCES'];

export default function AgentList() {
  const { wid, canEdit } = useWorkspaceInfo();
  const agents = useAgents(wid);
  if (agents.isLoading) return <LoadingRows rows={3} label="Loading agents" />;
  return (
    <div>
      {canEdit && <RunTaskForm />}
      {agents.error && !agents.data && (
        <ErrorState error={agents.error} onRetry={() => void agents.refetch()} retrying={agents.isFetching} />
      )}
      {agents.data?.length === 0 && (
        <EmptyState icon={<AgentsIcon size={20} />} title="No agents yet">
          The team is created with the workspace. Reload the page; if this stays empty, the backend did not start its agents.
        </EmptyState>
      )}
      <ul className="divide-y divide-border">
        {agents.data?.map((a) => <AgentRow key={a.id} agent={a} />)}
      </ul>
    </div>
  );
}

function AgentRow({ agent }: { agent: Agent }) {
  const { wid, canEdit } = useWorkspaceInfo();
  const command = useAgentCommand(wid);
  const commands: AgentCommand[] = agent.state === 'RETIRED' ? ['restore']
    : agent.state === 'PAUSED' ? ['resume', 'retire'] : ['pause', 'retire'];
  const role = label(agent.role);
  // most agents are named after their role, so "Reader / Reader" would repeat itself
  const roleLine = [role !== agent.name ? role : null, agent.specialty ? `specialist for ${label(agent.specialty).toLowerCase()}` : null]
    .filter(Boolean).join(', ');
  return (
    <li className={`flex gap-3 px-4 py-3 transition-opacity ${statusStyle('agent', agent.state).faded ? 'opacity-60' : ''}`}>
      <Avatar name={agent.name} />
      <div className="min-w-0 flex-1">
        <div className="flex h-7 items-center justify-between gap-2">
          <span className="truncate text-label text-fg" title={agent.name}>{agent.name}</span>
          <StatusBadge kind="agent" status={agent.state} />
        </div>
        {roleLine && <p className="truncate text-body-sm text-fg-muted" title={roleLine}>{roleLine.charAt(0).toUpperCase() + roleLine.slice(1)}</p>}
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3 text-caption text-fg-subtle">
          <span title="Average reward over rated actions, from 0 to 1">
            Score <span className="font-mono text-mono-sm tabular-nums text-fg">{formatNumber(agent.score, 2)}</span>
          </span>
          <span>{agent.ratedActions} rated</span>
          {agent.openActions > 0 && <span className="text-running-text">{agent.openActions} open</span>}
        </p>
        {agent.taskScores.length > 0 && (
          <div className="mt-2 space-y-1.5">
            {agent.taskScores.map((s) => (
              <div key={s.taskType} className="grid grid-cols-[minmax(0,8rem)_1fr_2.5rem] items-center gap-2 text-caption">
                <span className="truncate text-fg-muted">{label(s.taskType)}</span>
                <div className="h-1 overflow-hidden rounded-full bg-surface-3" role="meter" aria-label={`${agent.name} ${label(s.taskType)} score`}
                  aria-valuemin={0} aria-valuemax={1} aria-valuenow={s.score}>
                  <div className="h-1 rounded-full bg-fg-subtle transition-[width] duration-180 ease-out" style={{ width: `${Math.round(s.score * 100)}%` }} />
                </div>
                <span className="text-right font-mono text-mono-sm tabular-nums text-fg-subtle">{formatNumber(s.score, 2)}</span>
              </div>
            ))}
          </div>
        )}
        {canEdit && (
          <div className="mt-2.5 flex gap-2">
            {commands.map((c) => (
              <Button key={c} variant="secondary" size="xs" disabled={command.isPending}
                loading={command.isPending && command.variables?.command === c}
                onClick={() => command.mutate({ id: agent.id, command: c })}>{label(c)}</Button>
            ))}
          </div>
        )}
        <ErrorText error={command.error} />
      </div>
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
    <form className="border-b border-border px-4 py-4" onSubmit={run}>
      <Field label="Give the team a task">
        <div className="flex gap-2">
          <Select value={taskType} onChange={(e) => setTaskType(e.target.value as TaskType)}>
            {MANUAL_TASKS.map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </Select>
          <Button type="submit" disabled={needsNode && selection.length === 0} loading={submit.isPending}><PlayIcon size={14} />Run</Button>
        </div>
      </Field>
      {needsNode && selection.length === 0 && <p className="mt-1.5 text-caption text-fg-subtle">Select one or more nodes on the map first.</p>}
      {scoped && <p className="mt-1.5 text-caption text-fg-subtle">Runs on the {selection.length} selected node{selection.length > 1 ? 's' : ''}.</p>}
      <ErrorText error={submit.error} />
    </form>
  );
}
