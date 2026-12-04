import { describe, expect, it } from 'vitest';
import { statusStyle } from './status';

describe('statusStyle', () => {
  // one row per line of the Status badges table in DESIGN.md
  it.each([
    ['action', 'QUEUED', 'Queued', 'neutral', 'hollow'],
    ['action', 'WAITING_APPROVAL', 'Needs approval', 'warning', 'dot'],
    ['action', 'RUNNING', 'Running', 'running', 'pulse'],
    ['action', 'DONE', 'Done', 'success', 'dot'],
    ['action', 'FAILED', 'Failed', 'error', 'dot'],
    ['action', 'REJECTED', 'Rejected', 'neutral', 'dot'],
    ['agent', 'IDLE', 'Idle', 'neutral', 'dot'],
    ['agent', 'RUNNING', 'Working', 'running', 'pulse'],
    ['agent', 'PAUSED', 'Paused', 'warning', 'pause'],
    ['agent', 'RETIRED', 'Retired', 'neutral', 'none'],
    ['run', 'PLANNING', 'Planning', 'neutral', 'hollow'],
    ['run', 'QUEUED', 'Queued', 'neutral', 'hollow'],
    ['run', 'RUNNING', 'Running', 'running', 'pulse'],
    ['run', 'SUCCEEDED', 'Succeeded', 'success', 'dot'],
    ['run', 'FAILED', 'Failed', 'error', 'dot'],
    ['run', 'CANCELLED', 'Cancelled', 'neutral', 'dot'],
    ['socket', 'live', 'Live', 'success', 'dot'],
    ['socket', 'connecting', 'Connecting', 'neutral', 'hollow'],
    ['socket', 'offline', 'Offline', 'neutral', 'dot'],
  ] as const)('%s %s is "%s", %s, %s', (kind, status, text, tone, marker) => {
    expect(statusStyle(kind, status)).toMatchObject({ label: text, tone, marker });
  });

  it('fades retired agents only', () => {
    expect(statusStyle('agent', 'RETIRED').faded).toBe(true);
    expect(statusStyle('agent', 'IDLE').faded).toBeUndefined();
  });

  it('never shows a raw enum for a status it does not know', () => {
    expect(statusStyle('action', 'TIMED_OUT')).toEqual({ label: 'Timed out', tone: 'neutral', marker: 'dot' });
    expect(statusStyle('run', null).label).toBe('Unknown');
  });
});
