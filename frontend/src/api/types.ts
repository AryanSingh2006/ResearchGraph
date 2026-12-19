// Mirrors the backend DTOs (com.researchgraph.*Dtos). Ids are UUID strings, times ISO strings.

export type Json = Record<string, unknown>;

export interface ErrorBody {
  timestamp: string;
  status: number;
  error: string;
  message: string;
  path: string;
  details: Record<string, string>;
}

// ---- auth
export interface User {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: User;
}

/** Answer of POST /auth/demo: a signed-in throwaway account and the workspace made for it. */
export interface DemoSession {
  tokens: TokenResponse;
  workspaceId: string;
}

// ---- workspaces
export type WorkspaceRole = 'OWNER' | 'EDITOR' | 'VIEWER';

export interface Workspace {
  id: string;
  name: string;
  description: string | null;
  settings: Json;
  ownerId: string;
  myRole: WorkspaceRole;
  createdAt: string;
  updatedAt: string;
}

// ---- map
export const NODE_TYPES = ['PAGE', 'PAPER', 'DATASET', 'CODE', 'NOTE', 'QUESTION', 'RESULT'] as const;
export type NodeType = (typeof NODE_TYPES)[number];
export type EdgeStatus = 'SUGGESTED' | 'ACCEPTED' | 'REJECTED';
export type NoteKind = 'NOTE' | 'HIGHLIGHT' | 'COMMENT';

export interface NodeSummary {
  id: string;
  type: NodeType;
  title: string;
  url: string | null;
  summary: string | null;
  metadata: Json;
  posX: number;
  posY: number;
  importance: number;
  topicId: string | null;
  tagIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string | null;
}

export interface Note {
  id: string;
  nodeId: string;
  authorId: string | null;
  kind: NoteKind;
  body: string;
  quote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NodeDetail extends Omit<NodeSummary, 'tagIds'> {
  content: string | null;
  tags: Tag[];
  notes: Note[];
}

export interface Edge {
  id: string;
  sourceId: string;
  targetId: string;
  type: string;
  label: string | null;
  reason: string | null;
  status: EdgeStatus;
  createdByAgent: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Topic {
  id: string;
  name: string;
  color: string | null;
  createdAt: string;
}

export interface MapSnapshot {
  nodes: NodeSummary[];
  edges: Edge[];
  topics: Topic[];
}

export interface SearchResponse {
  nodes: NodeSummary[];
  notes: Note[];
  tags: Tag[];
  topics: Topic[];
}

export interface NodeCreate {
  type: NodeType;
  title: string;
  url?: string;
  summary?: string;
  content?: string;
  posX?: number;
  posY?: number;
  topicId?: string;
}

export interface NodeUpdate {
  title?: string;
  url?: string;
  summary?: string;
  content?: string;
  metadata?: Json;
  posX?: number;
  posY?: number;
  importance?: number;
  topicId?: string;
  clearTopic?: boolean;
}

// ---- timeline
export type MapEventType =
  | 'NODE_CREATED' | 'NODE_UPDATED' | 'NODE_DELETED' | 'NODE_TAGS_SET'
  | 'EDGE_CREATED' | 'EDGE_UPDATED' | 'EDGE_ACCEPTED' | 'EDGE_REJECTED' | 'EDGE_DELETED'
  | 'TOPIC_CREATED' | 'TOPIC_UPDATED' | 'TOPIC_DELETED'
  | 'TAG_CREATED' | 'TAG_DELETED'
  | 'NOTE_CREATED' | 'NOTE_UPDATED' | 'NOTE_DELETED';

export interface TimelineActor {
  kind: 'USER' | 'AGENT';
  id: string;
  name: string | null;
}

/** One map change. The payload holds only what the change set (see the backend services for each type). */
export interface TimelineEvent {
  id: number;
  eventType: MapEventType;
  entityType: string;
  entityId: string | null;
  /** null when the user or agent has been deleted since. */
  actor: TimelineActor | null;
  payload: Json;
  createdAt: string;
}

export interface TimelinePage {
  events: TimelineEvent[];
  nextAfterId: number | null;
}

// ---- agents
export type AgentRole =
  | 'READER' | 'SCOUT' | 'LIBRARIAN' | 'LINKER' | 'PLANNER' | 'ENV_SETUP' | 'RUNNER' | 'DEBUGGER' | 'CRITIC';
export type AgentState = 'IDLE' | 'RUNNING' | 'PAUSED' | 'RETIRED';
export type ActionStatus = 'QUEUED' | 'WAITING_APPROVAL' | 'RUNNING' | 'DONE' | 'FAILED' | 'REJECTED';
export const TASK_TYPES = [
  'SUMMARISE', 'FIND_SOURCES', 'CLUSTER', 'SUGGEST_LINKS', 'PLAN_EXPERIMENT', 'SETUP_ENV', 'RUN_EXPERIMENT',
  'FIX_ERROR', 'COMPARE_RESULTS',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export interface TaskScore {
  taskType: TaskType;
  score: number;
  ratedCount: number;
}

export interface Agent {
  id: string;
  name: string;
  role: AgentRole;
  strategy: string | null;
  specialty: TaskType | null;
  state: AgentState;
  score: number;
  ratedActions: number;
  mergedInto: string | null;
  openActions: number;
  taskScores: TaskScore[];
  createdAt: string;
}

export interface Action {
  id: string;
  agentId: string;
  agentName: string;
  taskType: TaskType;
  status: ActionStatus;
  needsApproval: boolean;
  redirected: boolean;
  summary: string | null;
  payload: Json | null;
  result: Json | null;
  reward: number | null;
  requestedBy: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface TaskRequest {
  taskType: TaskType;
  nodeIds?: string[];
  payload?: Json;
  agentId?: string;
}

// ---- experiments
export type RunStatus = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
export type ErrorClass =
  | 'MISSING_PACKAGE' | 'VERSION_CONFLICT' | 'DATA_NOT_FOUND' | 'CONFIG_ERROR' | 'TIMEOUT' | 'UNKNOWN';

export interface ExperimentSummary {
  id: string;
  title: string;
  question: string | null;
  template: string | null;
  sourceNodeId: string | null;
  runs: number;
  latestStatus: RunStatus | null;
  createdAt: string;
}

export interface RunSummary {
  id: string;
  attempt: number;
  status: RunStatus;
  parentRunId: string | null;
  fixId: string | null;
  params: Json;
  metrics: Record<string, number> | null;
  errorClass: ErrorClass | null;
  errorSignature: string | null;
  agentActionId: string | null;
  resultNodeId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface MetricRow {
  metric: string;
  reported: number;
  obtained: number;
  difference: number;
  relativeDifference: number;
  withinTolerance: boolean;
}

export interface FixUse {
  fixId: string;
  runId: string;
  description: string | null;
}

/** Built by the backend ReproducibilityCard; every key is optional because the status decides what is there. */
export interface Card {
  status?: string;
  runId?: string;
  attempt?: number;
  params?: Json;
  seed?: unknown;
  environment?: { python?: string; packages?: Record<string, string> };
  seconds?: number;
  fixesUsed?: FixUse[];
  verdict?: string;
  metrics?: MetricRow[];
  onlyReported?: string[];
  onlyObtained?: string[];
  obtained?: Record<string, number>;
  tolerance?: number;
  explanation?: string;
  explanationNote?: string;
}

export interface Experiment {
  id: string;
  workspaceId: string;
  title: string;
  question: string | null;
  sourceNodeId: string | null;
  template: string | null;
  plan: string | null;
  script: string | null;
  params: Json;
  packages: string[];
  reportedMetrics: Record<string, number> | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  runs: RunSummary[];
  card: Card | null;
  planActionId: string | null;
}

export interface Run extends Omit<RunSummary, 'fixId'> {
  experimentId: string;
  script: string | null;
  packages: string[];
  environment: Json | null;
  logs: string | null;
  errorMessage: string | null;
  fixesUsed: FixUse[];
}

export interface RunStarted {
  runId: string;
  actionId: string;
  waitsForApproval: boolean;
  params: Json;
}

export interface Suggestion {
  kind: string;
  changes: Json;
  params: Json;
  reason: string;
}

export interface ParamSpec {
  name: string;
  kind: 'INT' | 'DOUBLE';
  min: number;
  max: number;
  defaultValue: number;
  description: string | null;
}

export interface Template {
  name: string;
  title: string;
  description: string;
  packages: string[];
  params: ParamSpec[];
}

export interface ExperimentCreate {
  title: string;
  question?: string;
  sourceNodeId?: string;
  template?: string;
  params?: Json;
  reportedMetrics?: Record<string, number>;
}

// ---- memory
export type MemoryOutcome = 'SUCCESS' | 'FAILURE' | 'FIX';

export interface MemoryEntry {
  id: string;
  outcome: MemoryOutcome;
  runId: string | null;
  fixId: string | null;
  nodeId: string | null;
  agentId: string | null;
  summary: string;
  createdAt: string;
}

// ---- live feed
export interface FeedMessage<T = unknown> {
  type: string;
  workspaceId: string;
  data: T;
}

// ---- sharing
export interface Member {
  userId: string;
  email: string;
  displayName: string;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface ShareLink {
  id: string;
  token: string;
  path: string;
  expiresAt: string | null;
  revoked: boolean;
  createdAt: string;
}

export interface SharedWorkspace {
  workspaceId: string;
  name: string;
  description: string | null;
  expiresAt: string | null;
  map: MapSnapshot;
}

// ---- notifications
export interface TelegramStatus {
  enabled: boolean;
  botUsername: string | null;
  linked: boolean;
  linkedAt: string | null;
}

export interface TelegramLinkCode {
  code: string;
  url: string;
  expiresAt: string;
}
