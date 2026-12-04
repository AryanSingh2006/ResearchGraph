import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keys } from '../api/keys';
import type { Action, FeedMessage } from '../api/types';
import { action, agent, WID } from '../test/fixtures';
import { testQueryClient } from '../test/render';
import { useLiveFeed, useRunLog } from './useLive';

const socket = vi.hoisted(() => ({
  handlers: new Map<string, (m: FeedMessage) => void>(),
  status: null as ((connected: boolean) => void) | null,
}));

vi.mock('./stomp', () => ({
  live: {
    subscribe: (destination: string, handler: (m: FeedMessage) => void) => {
      socket.handlers.set(destination, handler);
      return () => socket.handlers.delete(destination);
    },
    onStatus: (listener: (connected: boolean) => void) => {
      socket.status = listener;
      listener(false);
      return () => {
        socket.status = null;
      };
    },
  },
}));

const topic = (channel: string) => `/topic/workspaces/${WID}/${channel}`;

function send(destination: string, type: string, data: unknown) {
  act(() => socket.handlers.get(destination)!({ type, workspaceId: WID, data }));
}

describe('useLiveFeed', () => {
  beforeEach(() => {
    socket.handlers.clear();
    socket.status = null;
  });

  function setup() {
    const client = testQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useLiveFeed(WID), { wrapper });
    return { client, hook };
  }

  it('subscribes to the workspace channels and reports the connection', () => {
    const { hook } = setup();
    expect([...socket.handlers.keys()].sort()).toEqual(
      ['actions', 'agents', 'map', 'runs'].map(topic));
    expect(hook.result.current).toBe(false);
    act(() => socket.status!(true));
    expect(hook.result.current).toBe(true);
  });

  it('writes action and agent updates into the cache', () => {
    const { client } = setup();
    client.setQueryData(keys.actions(WID), [action('a1', { status: 'QUEUED' })]);
    send(topic('actions'), 'ACTION_UPDATED', action('a1', { status: 'RUNNING' }));
    expect(client.getQueryData<Action[]>(keys.actions(WID))?.map((a) => a.status)).toEqual(['RUNNING']);

    send(topic('agents'), 'AGENT_UPDATED', agent('g1', { name: 'Linker' }));
    expect(client.getQueryData(keys.agents(WID))).toEqual([agent('g1', { name: 'Linker' })]);
  });

  it('marks the map and the run as stale on change messages', () => {
    const { client } = setup();
    client.setQueryData(keys.map(WID), { nodes: [], edges: [], topics: [] });
    client.setQueryData(keys.run(WID, 'r1'), { id: 'r1' });
    client.setQueryData(keys.memory(WID), []);
    send(topic('map'), 'MAP_EVENT', { eventType: 'CREATED', entityType: 'NODE', entityId: 'n1' });
    expect(client.getQueryState(keys.map(WID))?.isInvalidated).toBe(true);

    send(topic('runs'), 'RUN_UPDATED', { runId: 'r1', experimentId: 'x1', status: 'SUCCEEDED' });
    expect(client.getQueryState(keys.run(WID, 'r1'))?.isInvalidated).toBe(true);
    expect(client.getQueryState(keys.memory(WID))?.isInvalidated).toBe(true);
  });

  it('unsubscribes when the page closes', () => {
    const { hook } = setup();
    hook.unmount();
    expect(socket.handlers.size).toBe(0);
    expect(socket.status).toBeNull();
  });
});

describe('useRunLog', () => {
  beforeEach(() => socket.handlers.clear());

  const logOf = (rid: string) => `/topic/workspaces/${WID}/runs/${rid}/log`;

  it('does not subscribe while the run is not active', () => {
    const { result } = renderHook(() => useRunLog(WID, 'r1', false));
    expect(result.current).toEqual([]);
    expect(socket.handlers.size).toBe(0);
  });

  it('collects lines and starts over for another run', () => {
    const { result, rerender } = renderHook(({ rid }) => useRunLog(WID, rid, true), { initialProps: { rid: 'r1' } });
    send(logOf('r1'), 'RUN_LOG', { stream: 'stdout', line: 'epoch 1' });
    send(logOf('r1'), 'RUN_LOG', { stream: 'stderr', line: 'warning' });
    expect(result.current).toEqual([{ stream: 'stdout', line: 'epoch 1' }, { stream: 'stderr', line: 'warning' }]);

    rerender({ rid: 'r2' });
    expect(result.current).toEqual([]);
    expect([...socket.handlers.keys()]).toEqual([logOf('r2')]);
  });

  it('keeps only the latest lines of a long log', () => {
    const { result } = renderHook(() => useRunLog(WID, 'r1', true));
    act(() => {
      for (let i = 0; i < 2002; i++) {
        socket.handlers.get(logOf('r1'))!({ type: 'RUN_LOG', workspaceId: WID, data: { stream: 'stdout', line: `line ${i}` } });
      }
    });
    expect(result.current).toHaveLength(1501);
    expect(result.current.at(-1)?.line).toBe('line 2001');
  });
});
