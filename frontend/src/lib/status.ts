import { label } from './format';

/** Tones match DESIGN.md's four states plus neutral; lavender ("accent") is never a status. */
export type StatusTone = 'neutral' | 'success' | 'warning' | 'error' | 'running';

/** What sits before the badge label: a solid dot, a hollow one, a pulsing one, a pause icon or nothing. */
export type StatusMarker = 'dot' | 'hollow' | 'pulse' | 'pause' | 'none';

export type StatusKind = 'action' | 'agent' | 'run' | 'socket';

export interface StatusStyle {
  label: string;
  tone: StatusTone;
  marker: StatusMarker;
  /** Retired agents are drawn at 60% opacity. */
  faded?: boolean;
}

const s = (text: string, tone: StatusTone, marker: StatusMarker = 'dot', faded = false): StatusStyle =>
  ({ label: text, tone, marker, ...(faded ? { faded } : {}) });

// copied from the Status badges table in DESIGN.md
const STYLES: Record<StatusKind, Record<string, StatusStyle>> = {
  action: {
    QUEUED: s('Queued', 'neutral', 'hollow'),
    WAITING_APPROVAL: s('Needs approval', 'warning'),
    RUNNING: s('Running', 'running', 'pulse'),
    DONE: s('Done', 'success'),
    FAILED: s('Failed', 'error'),
    REJECTED: s('Rejected', 'neutral'),
  },
  agent: {
    IDLE: s('Idle', 'neutral'),
    RUNNING: s('Working', 'running', 'pulse'),
    PAUSED: s('Paused', 'warning', 'pause'),
    RETIRED: s('Retired', 'neutral', 'none', true),
  },
  run: {
    PLANNING: s('Planning', 'neutral', 'hollow'),
    QUEUED: s('Queued', 'neutral', 'hollow'),
    RUNNING: s('Running', 'running', 'pulse'),
    SUCCEEDED: s('Succeeded', 'success'),
    FAILED: s('Failed', 'error'),
    CANCELLED: s('Cancelled', 'neutral'),
  },
  socket: {
    live: s('Live', 'success'),
    connecting: s('Connecting', 'neutral', 'hollow'),
    offline: s('Offline', 'neutral'),
  },
};

export function statusStyle(kind: StatusKind, status: string | null | undefined): StatusStyle {
  if (!status) return s('Unknown', 'neutral', 'hollow');
  return STYLES[kind][status] ?? s(label(status), 'neutral');
}
