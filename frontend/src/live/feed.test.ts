import { describe, expect, it, vi } from 'vitest';
import { keys } from '../api/keys';
import type { Action, Agent } from '../api/types';
import { action, agent, WID } from '../test/fixtures';
import { testQueryClient } from '../test/render';
import { applyFeedMessage } from './feed';

describe('live feed', () => {
  it('upserts updated actions, newest first', () => {
    const qc = testQueryClient();
    qc.setQueryData(keys.actions(WID), [action('old', { createdAt: '2026-12-01T00:00:00Z', status: 'DONE' })]);

    applyFeedMessage(qc, WID, { type: 'ACTION_UPDATED', workspaceId: WID, data: action('new') });
    applyFeedMessage(qc, WID, { type: 'ACTION_UPDATED', workspaceId: WID, data: action('new', { status: 'RUNNING' }) });

    const list = qc.getQueryData<Action[]>(keys.actions(WID))!;
    expect(list.map((a) => [a.id, a.status])).toEqual([['new', 'RUNNING'], ['old', 'DONE']]);
  });

  it('replaces an agent card', () => {
    const qc = testQueryClient();
    qc.setQueryData(keys.agents(WID), [agent('r'), agent('c', { name: 'Critic' })]);
    applyFeedMessage(qc, WID, { type: 'AGENT_UPDATED', workspaceId: WID, data: agent('r', { state: 'PAUSED' }) });
    expect(qc.getQueryData<Agent[]>(keys.agents(WID))!.map((a) => a.state)).toEqual(['PAUSED', 'IDLE']);
  });

  it('refetches the map and the node on map events', () => {
    const qc = testQueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    applyFeedMessage(qc, WID, { type: 'MAP_EVENT', workspaceId: WID, data: { eventType: 'NODE_UPDATED', entityType: 'NODE', entityId: 'n' } });
    const invalidated = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(invalidated).toContain(JSON.stringify(keys.map(WID)));
    expect(invalidated).toContain(JSON.stringify(['node', WID]));
  });

  it('refetches the experiment, run and memory when a run finishes', () => {
    const qc = testQueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    applyFeedMessage(qc, WID, { type: 'RUN_UPDATED', workspaceId: WID, data: { runId: 'r', experimentId: 'x', status: 'SUCCEEDED' } });
    const invalidated = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(invalidated).toEqual(expect.arrayContaining([
      JSON.stringify(keys.experiment(WID, 'x')), JSON.stringify(keys.run(WID, 'r')), JSON.stringify(keys.memory(WID)),
    ]));
  });
});
