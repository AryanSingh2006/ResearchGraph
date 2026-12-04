import type {
  Action, Agent, Edge, Experiment, NodeDetail, NodeSummary, ParamSpec, Run, RunSummary, Tag, Topic, TokenResponse, Workspace,
} from '../api/types';

export const WID = '11111111-1111-1111-1111-111111111111';
const t = '2026-12-03T10:00:00Z';

export function tokens(n = 1): TokenResponse {
  return {
    accessToken: `access-${n}`,
    refreshToken: `refresh-${n}`,
    expiresIn: 900,
    user: { id: 'u1', email: 'ada@example.com', displayName: 'Ada', createdAt: t },
  };
}

export function node(id: string, over: Partial<NodeSummary> = {}): NodeSummary {
  return {
    id, type: 'PAPER', title: `Node ${id}`, url: null, summary: null, metadata: {}, posX: 0, posY: 0, importance: 0,
    topicId: null, tagIds: [], createdAt: t, updatedAt: t, ...over,
  };
}

export function nodeDetail(id: string, over: Partial<NodeDetail> = {}): NodeDetail {
  const base: Partial<NodeSummary> = node(id);
  delete base.tagIds;
  return { ...(base as Omit<NodeSummary, 'tagIds'>), content: null, tags: [], notes: [], ...over };
}

export function edge(id: string, sourceId: string, targetId: string, over: Partial<Edge> = {}): Edge {
  return {
    id, sourceId, targetId, type: 'RELATED', label: null, reason: null, status: 'ACCEPTED', createdByAgent: null,
    createdAt: t, updatedAt: t, ...over,
  };
}

export function topic(id: string, name = `Topic ${id}`): Topic {
  return { id, name, color: '#38B8D0', createdAt: t };
}

export function tag(id: string, name = `tag-${id}`): Tag {
  return { id, name, color: null };
}

export function action(id: string, over: Partial<Action> = {}): Action {
  return {
    id, agentId: 'a1', agentName: 'Runner', taskType: 'RUN_EXPERIMENT', status: 'WAITING_APPROVAL', needsApproval: true,
    redirected: false, summary: 'Runner: run attempt 1', payload: { params: { dropout: 0.5 } }, result: null, reward: null,
    requestedBy: 'u1', decidedBy: null, decidedAt: null, startedAt: null, finishedAt: null, createdAt: t, ...over,
  };
}

export function agent(id: string, over: Partial<Agent> = {}): Agent {
  return {
    id, name: 'Runner', role: 'RUNNER', strategy: null, specialty: null, state: 'IDLE', score: 0.5, ratedActions: 0,
    mergedInto: null, openActions: 0, taskScores: [], createdAt: t, ...over,
  };
}

export function run(id: string, params: Record<string, number>, metrics: Record<string, number> | null,
  status: RunSummary['status'] = 'SUCCEEDED'): RunSummary {
  return {
    id, attempt: 1, status, parentRunId: null, fixId: null, params, metrics, errorClass: null, errorSignature: null,
    agentActionId: null, resultNodeId: null, createdAt: t, startedAt: t, finishedAt: t,
  };
}

export function runDetail(id: string, over: Partial<Run> = {}): Run {
  const summary: Partial<RunSummary> = run(id, { dropout: 0.5 }, null);
  delete summary.fixId;
  return {
    ...(summary as Omit<RunSummary, 'fixId'>), experimentId: 'x1', script: null, packages: [], environment: null, logs: null, errorMessage: null,
    fixesUsed: [], ...over,
  };
}

export function experiment(id: string, over: Partial<Experiment> = {}): Experiment {
  return {
    id, workspaceId: WID, title: `Experiment ${id}`, question: null, sourceNodeId: null, template: null, plan: null,
    script: null, params: {}, packages: [], reportedMetrics: null, createdBy: 'u1', createdAt: t, updatedAt: t, runs: [],
    card: null, planActionId: null, ...over,
  };
}

export function workspace(id: string, over: Partial<Workspace> = {}): Workspace {
  return {
    id, name: `Workspace ${id}`, description: null, settings: {}, ownerId: 'u1', myRole: 'OWNER', createdAt: t, updatedAt: t,
    ...over,
  };
}

export const DROPOUT_SPECS: ParamSpec[] = [
  { name: 'dropout', kind: 'DOUBLE', min: 0, max: 0.9, defaultValue: 0.5, description: null },
  { name: 'epochs', kind: 'INT', min: 10, max: 5000, defaultValue: 400, description: null },
];
