import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http as mock, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { currentId, useUndoStore } from '../store/undoStore';
import { edge, node, nodeDetail, tag, WID } from '../test/fixtures';
import { testQueryClient } from '../test/render';
import { server } from '../test/server';
import { keys } from './keys';
import { useCreateEdge, useDeleteMany, useMoveNodes, useUpdateNodes } from './map';
import type { MapSnapshot, Note } from './types';

const base = `/api/v1/workspaces/${WID}`;
type Call = { method: string; path: string; body: unknown };

function setup(map: MapSnapshot) {
  const calls: Call[] = [];
  let made = 0;
  server.use(
    mock.get(`${base}/map`, () => HttpResponse.json(map)),
    mock.get(`${base}/nodes/a`, () => HttpResponse.json(nodeDetail('a', {
      title: 'Dropout paper', content: 'Full text', topicId: 't1', posX: 40, posY: 80, importance: 3,
      tags: [tag('g1', 'regularisation')],
      notes: [
        { id: 'n2', nodeId: 'a', authorId: 'u1', kind: 'COMMENT', body: 'Second', quote: null, createdAt: '2026-12-02T00:00:00Z', updatedAt: '' },
        { id: 'n1', nodeId: 'a', authorId: 'u1', kind: 'HIGHLIGHT', body: 'First', quote: 'p = 0.5', createdAt: '2026-12-01T00:00:00Z', updatedAt: '' },
      ] as Note[],
    }))),
    mock.all(`${base}/*`, async ({ request }) => {
      const path = new URL(request.url).pathname.replace(base, '');
      const body = ['GET', 'DELETE'].includes(request.method) ? null : await request.json();
      calls.push({ method: request.method, path, body });
      if (request.method === 'POST' && path === '/nodes') return HttpResponse.json(node('a2'));
      if (request.method === 'POST' && path === '/edges') return HttpResponse.json(edge(`e-new${++made}`, 'x', 'y'));
      return HttpResponse.json({});
    }),
  );
  const client = testQueryClient();
  client.setQueryData(keys.map(WID), map);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { calls, client, wrapper };
}

const map = {
  nodes: [node('a', { posX: 40, posY: 80, topicId: 't1' }), node('b', { posX: 400, posY: 80 })],
  edges: [edge('e1', 'a', 'b', { type: 'SUPPORTS', reason: 'same method' }), edge('e2', 'b', 'a', { status: 'SUGGESTED' })],
  topics: [],
} as unknown as MapSnapshot;

const changes = (calls: Call[], from: number) => calls.slice(from).filter((c) => c.method !== 'GET');

describe('undo', () => {
  beforeEach(() => useUndoStore.getState().clear());

  it('puts moved nodes back where they were, topic included', async () => {
    const { calls, wrapper } = setup(map);
    const { result } = renderHook(() => useMoveNodes(WID), { wrapper });
    act(() => result.current.mutate([{ id: 'a', x: 500, y: 500, topicId: null }]));
    await waitFor(() => expect(useUndoStore.getState().past).toHaveLength(1));
    const from = calls.length;
    await act(() => useUndoStore.getState().undo());
    expect(changes(calls, from)).toEqual([{ method: 'PATCH', path: '/nodes/a', body: { posX: 40, posY: 80, topicId: 't1' } }]);
    expect(useUndoStore.getState().notice?.text).toBe('Undone: move to another topic');
  });

  it('gives nodes their old topic back after a group change', async () => {
    const { calls, wrapper } = setup(map);
    const { result } = renderHook(() => useUpdateNodes(WID), { wrapper });
    act(() => result.current.mutate({ ids: ['a', 'b'], topicId: 't9' }));
    await waitFor(() => expect(useUndoStore.getState().past).toHaveLength(1));
    const from = calls.length;
    await act(() => useUndoStore.getState().undo());
    expect(changes(calls, from)).toEqual(expect.arrayContaining([
      { method: 'PATCH', path: '/nodes/a', body: { topicId: 't1' } },
      { method: 'PATCH', path: '/nodes/b', body: { clearTopic: true } },
    ]));
  });

  it('removes a new link again', async () => {
    const { calls, wrapper } = setup(map);
    const { result } = renderHook(() => useCreateEdge(WID), { wrapper });
    act(() => result.current.mutate({ sourceId: 'a', targetId: 'b', type: 'RELATED' }));
    await waitFor(() => expect(useUndoStore.getState().past).toHaveLength(1));
    const from = calls.length;
    await act(() => useUndoStore.getState().undo());
    expect(changes(calls, from)).toEqual([{ method: 'DELETE', path: '/edges/e-new1', body: null }]);
  });

  it('brings a deleted node back with its tags, notes in order and accepted links, under a new id', async () => {
    const { calls, wrapper } = setup(map);
    const { result } = renderHook(() => useDeleteMany(WID), { wrapper });
    act(() => result.current.mutate({ nodeIds: ['a'], edgeIds: [] }));
    // the step is there at once, before the server has answered
    expect(useUndoStore.getState().past).toHaveLength(1);
    await waitFor(() => expect(calls).toContainEqual({ method: 'DELETE', path: '/nodes/a', body: null }));
    const from = calls.length;
    await act(() => useUndoStore.getState().undo());
    expect(changes(calls, from)).toEqual([
      { method: 'POST', path: '/nodes', body: {
        type: 'PAPER', title: 'Dropout paper', content: 'Full text', metadata: {}, posX: 40, posY: 80, importance: 3, topicId: 't1',
      } },
      { method: 'PUT', path: '/nodes/a2/tags', body: { tagIds: ['g1'] } },
      { method: 'POST', path: '/nodes/a2/notes', body: { kind: 'HIGHLIGHT', body: 'First', quote: 'p = 0.5' } },
      { method: 'POST', path: '/nodes/a2/notes', body: { kind: 'COMMENT', body: 'Second' } },
      // only the accepted link: the suggestion would come back as accepted
      { method: 'POST', path: '/edges', body: { sourceId: 'a2', targetId: 'b', type: 'SUPPORTS', reason: 'same method' } },
    ]);
    expect(currentId('a')).toBe('a2');
    expect(currentId('e1')).toBe('e-new1');
  });

  it('an older step follows the node to its new id', async () => {
    const { calls, wrapper } = setup(map);
    const moves = renderHook(() => useMoveNodes(WID), { wrapper });
    const deletes = renderHook(() => useDeleteMany(WID), { wrapper });
    act(() => moves.result.current.mutate([{ id: 'a', x: 1, y: 2 }]));
    await waitFor(() => expect(useUndoStore.getState().past).toHaveLength(1));
    act(() => deletes.result.current.mutate({ nodeIds: ['a'], edgeIds: [] }));
    await waitFor(() => expect(useUndoStore.getState().past).toHaveLength(2));
    await act(() => useUndoStore.getState().undo());
    const from = calls.length;
    await act(() => useUndoStore.getState().undo());
    expect(changes(calls, from)).toEqual([{ method: 'PATCH', path: '/nodes/a2', body: { posX: 40, posY: 80 } }]);
  });

  it('an undo pressed before the change is saved waits for it, and a failed change leaves no step', async () => {
    const { calls, wrapper } = setup(map);
    server.use(mock.patch(`${base}/nodes/b`, () => HttpResponse.json({ message: 'Node not found' }, { status: 404 })));
    const { result } = renderHook(() => useMoveNodes(WID), { wrapper });
    act(() => result.current.mutate([{ id: 'a', x: 500, y: 500 }]));
    await act(() => useUndoStore.getState().undo());
    const patches = calls.filter((c) => c.method === 'PATCH').map((c) => c.body);
    expect(patches).toEqual([{ posX: 500, posY: 500 }, { posX: 40, posY: 80 }]);

    act(() => result.current.mutate([{ id: 'b', x: 9, y: 9 }]));
    expect(useUndoStore.getState().past).toHaveLength(1);
    await waitFor(() => expect(useUndoStore.getState().past).toHaveLength(0));
  });

  it('says so when there is nothing to undo, and when an undo fails', async () => {
    await act(() => useUndoStore.getState().undo());
    expect(useUndoStore.getState().notice?.text).toBe('Nothing to undo');
    useUndoStore.getState().push({ label: 'move', undo: () => Promise.reject(new Error('Node not found')), redo: async () => {} });
    await act(() => useUndoStore.getState().undo());
    expect(useUndoStore.getState().notice).toMatchObject({ text: 'Could not undo move: Node not found', error: true });
    expect(useUndoStore.getState().past).toHaveLength(0);
    expect(useUndoStore.getState().future).toHaveLength(0);
    await act(() => useUndoStore.getState().redo());
    expect(useUndoStore.getState().notice?.text).toBe('Nothing to redo');
  });

  it('quick presses run one after another instead of getting lost', async () => {
    const order: string[] = [];
    const step = (label: string) => ({
      label,
      undo: () => new Promise((r) => setTimeout(() => r(order.push(`undo ${label}`)), 5)),
      redo: () => new Promise((r) => setTimeout(() => r(order.push(`redo ${label}`)), 5)),
    });
    useUndoStore.getState().push(step('one'));
    useUndoStore.getState().push(step('two'));
    const { undo, redo } = useUndoStore.getState();
    await act(() => Promise.all([undo(), undo(), redo()]));
    expect(order).toEqual(['undo two', 'undo one', 'redo one']);
  });

  it('redoes a move, and a new change clears what could be redone', async () => {
    const { calls, wrapper } = setup(map);
    const { result } = renderHook(() => useMoveNodes(WID), { wrapper });
    act(() => result.current.mutate([{ id: 'a', x: 500, y: 500 }]));
    await act(() => useUndoStore.getState().undo());
    expect(useUndoStore.getState().future).toHaveLength(1);
    const from = calls.length;
    await act(() => useUndoStore.getState().redo());
    expect(changes(calls, from)).toEqual([{ method: 'PATCH', path: '/nodes/a', body: { posX: 500, posY: 500 } }]);
    expect(useUndoStore.getState().notice?.text).toBe('Redone: move');
    expect(useUndoStore.getState().past).toHaveLength(1);

    await act(() => useUndoStore.getState().undo());
    act(() => result.current.mutate([{ id: 'b', x: 1, y: 1 }]));
    expect(useUndoStore.getState().future).toHaveLength(0);
  });

  it('redoes a delete on the restored node, and a second undo restores it again', async () => {
    const { calls, wrapper } = setup(map);
    const { result } = renderHook(() => useDeleteMany(WID), { wrapper });
    act(() => result.current.mutate({ nodeIds: ['a'], edgeIds: [] }));
    await act(() => useUndoStore.getState().undo());
    const from = calls.length;
    await act(() => useUndoStore.getState().redo());
    expect(changes(calls, from)).toEqual([{ method: 'DELETE', path: '/nodes/a2', body: null }]);
    const again = calls.length;
    await act(() => useUndoStore.getState().undo());
    expect(changes(calls, again)[0]).toMatchObject({ method: 'POST', path: '/nodes' });
  });

  it('redoes a new link between the current ids and follows it for the next undo', async () => {
    const { calls, wrapper } = setup(map);
    const { result } = renderHook(() => useCreateEdge(WID), { wrapper });
    act(() => result.current.mutate({ sourceId: 'a', targetId: 'b', type: 'RELATED' }));
    await waitFor(() => expect(useUndoStore.getState().past).toHaveLength(1));
    await act(() => useUndoStore.getState().undo());
    const from = calls.length;
    await act(() => useUndoStore.getState().redo());
    await act(() => useUndoStore.getState().undo());
    expect(changes(calls, from)).toEqual([
      { method: 'POST', path: '/edges', body: { sourceId: 'a', targetId: 'b', type: 'RELATED' } },
      { method: 'DELETE', path: '/edges/e-new2', body: null },
    ]);
  });
});
