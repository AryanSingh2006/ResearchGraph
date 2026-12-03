import type { ActionStatus, AgentState, RunStatus } from '../api/types';
import { Badge, type Tone } from '../components/ui';
import { label } from '../lib/format';

const tones: Record<string, Tone> = {
  QUEUED: 'neutral',
  WAITING_APPROVAL: 'warning',
  RUNNING: 'info',
  DONE: 'success',
  SUCCEEDED: 'success',
  FAILED: 'danger',
  REJECTED: 'neutral',
  CANCELLED: 'neutral',
  IDLE: 'neutral',
  PAUSED: 'warning',
  RETIRED: 'neutral',
};

export function StatusBadge({ status }: { status: ActionStatus | AgentState | RunStatus | string }) {
  return <Badge tone={tones[status] ?? 'neutral'} dot className={status === 'RUNNING' ? '[&>span:first-child]:animate-pulse' : ''}>{label(status)}</Badge>;
}
