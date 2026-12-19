import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from './client';
import { completeDemoStep } from '../lib/demoGuide';
import { keys } from './keys';
import type { Action, ActionStatus, Agent, Json, TaskRequest, TaskType } from './types';

const ws = (wid: string) => `/workspaces/${wid}`;

export function useAgents(wid: string) {
  return useQuery({ queryKey: keys.agents(wid), queryFn: () => get<Agent[]>(`${ws(wid)}/agents`) });
}

export function useActions(wid: string) {
  return useQuery({
    queryKey: keys.actions(wid),
    queryFn: () => get<Action[]>(`${ws(wid)}/actions`, { limit: 100 }),
  });
}

const OPEN: ActionStatus[] = ['QUEUED', 'WAITING_APPROVAL', 'RUNNING'];

/** True while a task of this type that includes the node has not finished; the backend refuses a second one. */
export function nodeBusy(actions: Action[] | undefined, taskType: TaskType, nodeId: string): boolean {
  return (actions ?? []).some((a) => a.taskType === taskType && OPEN.includes(a.status)
    && (a.payload as { nodeIds?: string[] } | null)?.nodeIds?.includes(nodeId) === true);
}

/** Puts a changed action into the cached list (newest first) and keeps the list short. */
export function upsertAction(list: Action[] | undefined, action: Action): Action[] {
  const rest = (list ?? []).filter((a) => a.id !== action.id);
  return [action, ...rest].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200);
}

export function upsertAgent(list: Agent[] | undefined, agent: Agent): Agent[] {
  const found = (list ?? []).some((a) => a.id === agent.id);
  return found ? list!.map((a) => (a.id === agent.id ? agent : a)) : [...(list ?? []), agent];
}

function useActionMutation(wid: string, fn: (id: string) => Promise<Action>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (action) => qc.setQueryData<Action[]>(keys.actions(wid), (list) => upsertAction(list, action)),
  });
}

export function useApprove(wid: string) {
  return useActionMutation(wid, (id) => post<Action>(`${ws(wid)}/actions/${id}/approve`).then((action) => {
    completeDemoStep('approve');
    return action;
  }));
}

export function useReject(wid: string) {
  return useActionMutation(wid, (id) => post<Action>(`${ws(wid)}/actions/${id}/reject`));
}

export function useRedirect(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, instructions, payload }: { id: string; instructions: string; payload?: Json }) =>
      post<Action>(`${ws(wid)}/actions/${id}/redirect`, { instructions, payload }),
    onSuccess: (action) => qc.setQueryData<Action[]>(keys.actions(wid), (list) => upsertAction(list, action)),
  });
}

export function useSubmitTask(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (task: TaskRequest) => post<Action>(`${ws(wid)}/tasks`, task),
    onSuccess: (action) => qc.setQueryData<Action[]>(keys.actions(wid), (list) => upsertAction(list, action)),
  });
}

export type AgentCommand = 'pause' | 'resume' | 'retire' | 'restore';

export function useAgentCommand(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, command }: { id: string; command: AgentCommand }) =>
      post<Agent>(`${ws(wid)}/agents/${id}/${command}`),
    onSuccess: (agent) => qc.setQueryData<Agent[]>(keys.agents(wid), (list) => upsertAgent(list, agent)),
  });
}
