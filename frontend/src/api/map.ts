import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, patch, post, put } from './client';
import { currentId, recordUndo, useUndoStore } from '../store/undoStore';
import { completeDemoStep } from '../lib/demoGuide';
import { keys } from './keys';
import type {
  Edge, MapSnapshot, NodeCreate, NodeDetail, NodeSummary, NodeUpdate, Note, NoteKind, SearchResponse, Tag, Topic,
} from './types';

const ws = (wid: string) => `/workspaces/${wid}`;

export function useMap(wid: string) {
  return useQuery({ queryKey: keys.map(wid), queryFn: () => get<MapSnapshot>(`${ws(wid)}/map`) });
}

export function useNode(wid: string, nid: string | null) {
  return useQuery({
    queryKey: keys.node(wid, nid ?? ''),
    queryFn: () => get<NodeDetail>(`${ws(wid)}/nodes/${nid}`),
    enabled: !!nid,
  });
}

export function useTags(wid: string) {
  return useQuery({ queryKey: keys.tags(wid), queryFn: () => get<Tag[]>(`${ws(wid)}/tags`) });
}

export function useSearch(wid: string, q: string) {
  return useQuery({
    queryKey: keys.search(wid, q),
    queryFn: () => get<SearchResponse>(`${ws(wid)}/search`, { q, limit: 10 }),
    enabled: q.trim().length >= 2,
    staleTime: 10_000,
  });
}

/** Most map writes change the snapshot and the open node, so they share one refresh. */
function useMapMutation<A, R>(wid: string, fn: (args: A) => Promise<R>, nodeOf?: (args: A) => string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_result, args) => {
      qc.invalidateQueries({ queryKey: keys.map(wid) });
      const nid = nodeOf?.(args);
      if (nid) {
        qc.invalidateQueries({ queryKey: keys.node(wid, nid) });
      }
    },
  });
}

export function useCreateNode(wid: string) {
  return useMapMutation(wid, (body: NodeCreate) => post<NodeSummary>(`${ws(wid)}/nodes`, body));
}

export function useUpdateNode(wid: string) {
  return useMapMutation(
    wid,
    ({ id, body }: { id: string; body: NodeUpdate }) => patch<NodeDetail>(`${ws(wid)}/nodes/${id}`, body),
    (args) => args.id,
  );
}

/** Saving a dragged position: patch the cache right away so the node does not jump back while the call runs. */
export function useMoveNode(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, x, y }: { id: string; x: number; y: number }) =>
      patch<NodeDetail>(`${ws(wid)}/nodes/${id}`, { posX: x, posY: y }),
    onMutate: ({ id, x, y }) => {
      qc.setQueryData<MapSnapshot>(keys.map(wid), (map) =>
        map && { ...map, nodes: map.nodes.map((n) => (n.id === id ? { ...n, posX: x, posY: y } : n)) });
    },
  });
}

export interface NodeMove {
  id: string;
  x: number;
  y: number;
  /** Set when the drop also moved the node into a topic, or out of one (null). */
  topicId?: string | null;
}

const topicPatch = (topicId: string | null | undefined) =>
  (topicId === null ? { clearTopic: true } : topicId ? { topicId } : {});

/** Saves positions (and topics); also how a move is taken back. */
function saveMoves(wid: string, moves: NodeMove[]) {
  return Promise.all(moves.map(({ id, x, y, topicId }) =>
    patch<NodeDetail>(`${ws(wid)}/nodes/${currentId(id)}`, { posX: x, posY: y, ...topicPatch(topicId) })));
}

/**
 * Moving several nodes at once (a dragged selection or a topic frame). Same instant cache patch as above.
 * A topic change from the same drop goes in the same request: two parallel requests for one node would race,
 * and the one saved last would undo the other.
 */
export function useMoveNodes(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (moves: NodeMove[]) => saveMoves(wid, moves),
    onMutate: (moves) => {
      const byId = new Map(moves.map((m) => [m.id, m]));
      const before: NodeMove[] = (qc.getQueryData<MapSnapshot>(keys.map(wid))?.nodes ?? [])
        .filter((n) => byId.has(n.id))
        .map((n) => ({ id: n.id, x: n.posX, y: n.posY, ...(byId.get(n.id)!.topicId === undefined ? {} : { topicId: n.topicId }) }));
      qc.setQueryData<MapSnapshot>(keys.map(wid), (map) => map && {
        ...map,
        nodes: map.nodes.map((n) => {
          const m = byId.get(n.id);
          if (!m) return n;
          return { ...n, posX: m.x, posY: m.y, ...(m.topicId === undefined ? {} : { topicId: m.topicId }) };
        }),
      });
      const regrouped = moves.some((m) => m.topicId !== undefined);
      const refresh = () => qc.invalidateQueries({ queryKey: keys.map(wid) });
      const undo = before.length ? recordUndo(
        regrouped ? 'move to another topic' : 'move',
        () => saveMoves(wid, before).then(refresh),
        () => saveMoves(wid, moves).then(refresh),
      ) : null;
      return { undo };
    },
    onSuccess: (_r, _moves, context) => context?.undo?.done(),
    onError: (_e, _moves, context) => context?.undo?.failed(),
    onSettled: (_r, _e, moves) => {
      if (moves.some((m) => m.topicId !== undefined)) qc.invalidateQueries({ queryKey: keys.map(wid) });
      moves.filter((m) => m.topicId !== undefined).forEach((m) => qc.invalidateQueries({ queryKey: keys.node(wid, m.id) }));
    },
  });
}

interface NodesChange {
  ids: string[];
  topicId?: string | null;
  importance?: number;
}

/**
 * The same change for several nodes: topic (null takes them out of their topic) and / or importance.
 * The cache is patched first so a node dropped into a topic frame does not flash back to its old one.
 */
export function useUpdateNodes(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, topicId, importance }: NodesChange) =>
      Promise.all(ids.map((id) => patch<NodeDetail>(`${ws(wid)}/nodes/${currentId(id)}`, {
        ...topicPatch(topicId),
        ...(importance === undefined ? {} : { importance }),
      }))),
    onMutate: ({ ids, topicId, importance }) => {
      const set = new Set(ids);
      const before = (qc.getQueryData<MapSnapshot>(keys.map(wid))?.nodes ?? []).filter((n) => set.has(n.id))
        .map((n) => ({ id: n.id, topicId: n.topicId, importance: n.importance }));
      qc.setQueryData<MapSnapshot>(keys.map(wid), (map) => map && {
        ...map,
        nodes: map.nodes.map((n) => (set.has(n.id) ? {
          ...n,
          ...(topicId === undefined ? {} : { topicId }),
          ...(importance === undefined ? {} : { importance }),
        } : n)),
      });
      const label = topicId === null ? 'take out of topic' : topicId ? 'move to another topic' : 'importance change';
      const refresh = () => qc.invalidateQueries({ queryKey: keys.map(wid) });
      const undo = before.length ? recordUndo(
        label,
        () => Promise.all(before.map((b) => patch(`${ws(wid)}/nodes/${currentId(b.id)}`, {
          ...(topicId === undefined ? {} : b.topicId ? { topicId: b.topicId } : { clearTopic: true }),
          ...(importance === undefined ? {} : { importance: b.importance }),
        }))).then(refresh),
        () => Promise.all(ids.map((id) => patch(`${ws(wid)}/nodes/${currentId(id)}`, {
          ...topicPatch(topicId),
          ...(importance === undefined ? {} : { importance }),
        }))).then(refresh),
      ) : null;
      return { undo };
    },
    onSuccess: (_r, _change, context) => context?.undo?.done(),
    onError: (_e, _change, context) => context?.undo?.failed(),
    onSettled: (_r, _e, { ids }) => {
      qc.invalidateQueries({ queryKey: keys.map(wid) });
      ids.forEach((id) => qc.invalidateQueries({ queryKey: keys.node(wid, id) }));
    },
  });
}

/**
 * Brings deleted nodes back with their content, tags and notes, then their links. The server gives them new ids, so
 * the old ones are mapped to the new ones for any older undo step. Only accepted links come back: a suggestion would
 * return as an accepted link, which nobody decided.
 */
async function restore(wid: string, nodes: NodeDetail[], links: Edge[]) {
  const { alias } = useUndoStore.getState();
  for (const n of nodes) {
    const made = await post<NodeSummary>(`${ws(wid)}/nodes`, {
      type: n.type, title: n.title, url: n.url ?? undefined, summary: n.summary ?? undefined,
      content: n.content ?? undefined, metadata: n.metadata ?? undefined, posX: n.posX, posY: n.posY,
      importance: n.importance, topicId: n.topicId ?? undefined,
    });
    alias(n.id, made.id);
    if (n.tags.length) await put(`${ws(wid)}/nodes/${made.id}/tags`, { tagIds: n.tags.map((t) => t.id) });
    const notes = [...n.notes].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const note of notes) {
      await post(`${ws(wid)}/nodes/${made.id}/notes`, { kind: note.kind, body: note.body, quote: note.quote ?? undefined });
    }
  }
  // a link whose other end is gone by now is skipped rather than failing the whole undo
  await Promise.allSettled(links.map(async (e) => {
    const made = await post<Edge>(`${ws(wid)}/edges`, {
      sourceId: currentId(e.sourceId), targetId: currentId(e.targetId), type: e.type,
      label: e.label ?? undefined, reason: e.reason ?? undefined,
    });
    alias(e.id, made.id);
  }));
}

/** Deletes nodes and links together, as the Delete key does on the canvas. Ctrl + Z brings them back. */
export function useDeleteMany(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ nodeIds, edgeIds }: { nodeIds: string[]; edgeIds: string[] }) => {
      // the full nodes (content, notes) are kept so they can be put back
      const details = await Promise.all(nodeIds.map((id) => qc.fetchQuery({
        queryKey: keys.node(wid, id),
        queryFn: () => get<NodeDetail>(`${ws(wid)}/nodes/${id}`),
        staleTime: 10_000,
      })));
      await Promise.all(edgeIds.map((id) => del(`${ws(wid)}/edges/${id}`)));
      await Promise.all(nodeIds.map((id) => del(`${ws(wid)}/nodes/${id}`)));
      return details;
    },
    // nodes and links disappear at once (a node with its links); the refresh below brings them back if it failed
    onMutate: ({ nodeIds, edgeIds }) => {
      const nodes = new Set(nodeIds);
      const edges = new Set(edgeIds);
      const gone = (e: Edge) => edges.has(e.id) || nodes.has(e.sourceId) || nodes.has(e.targetId);
      const links = (qc.getQueryData<MapSnapshot>(keys.map(wid))?.edges ?? []).filter(gone);
      qc.setQueryData<MapSnapshot>(keys.map(wid), (map) => map && {
        ...map,
        nodes: map.nodes.filter((n) => !nodes.has(n.id)),
        edges: map.edges.filter((e) => !gone(e)),
      });
      const accepted = links.filter((e) => e.status === 'ACCEPTED');
      if (!nodeIds.length && !accepted.length) return { undo: null };
      const label = nodeIds.length
        ? `delete ${nodeIds.length === 1 ? 'node' : `${nodeIds.length} nodes`}`
        : `delete ${accepted.length === 1 ? 'link' : `${accepted.length} links`}`;
      const refresh = () => qc.invalidateQueries({ queryKey: keys.map(wid) });
      const undo = recordUndo<NodeDetail[]>(
        label,
        (details) => restore(wid, details, accepted).then(refresh),
        // deleting again: links of the deleted nodes go with them, the others one by one (some may be gone already)
        async () => {
          await Promise.allSettled(accepted.filter((e) => !nodes.has(e.sourceId) && !nodes.has(e.targetId))
            .map((e) => del(`${ws(wid)}/edges/${currentId(e.id)}`)));
          await Promise.all(nodeIds.map((id) => del(`${ws(wid)}/nodes/${currentId(id)}`)));
          await refresh();
        },
      );
      return { undo };
    },
    onSuccess: (details, _ids, context) => context?.undo?.done(details),
    onError: (_e, _ids, context) => context?.undo?.failed(),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.map(wid) }),
  });
}

export function useCreateEdge(wid: string) {
  const qc = useQueryClient();
  return useMapMutation(wid, async (body: { sourceId: string; targetId: string; type: string; label?: string }) => {
    const refresh = () => qc.invalidateQueries({ queryKey: keys.map(wid) });
    const undo = recordUndo<Edge>(
      'new link',
      (edge) => del(`${ws(wid)}/edges/${currentId(edge.id)}`).then(refresh),
      async (edge) => {
        const made = await post<Edge>(`${ws(wid)}/edges`,
          { ...body, sourceId: currentId(body.sourceId), targetId: currentId(body.targetId) });
        useUndoStore.getState().alias(edge.id, made.id);
        await refresh();
      },
    );
    try {
      const edge = await post<Edge>(`${ws(wid)}/edges`, body);
      undo.done(edge);
      completeDemoStep('link');
      return edge;
    } catch (e) {
      undo.failed();
      throw e;
    }
  });
}

export function useDecideEdge(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      post<Edge>(`${ws(wid)}/edges/${id}/${accept ? 'accept' : 'reject'}`),
    onSuccess: (edge) => {
      if (edge.status === 'ACCEPTED') completeDemoStep('link');
      qc.setQueryData<MapSnapshot>(keys.map(wid), (map) =>
        map && {
          ...map,
          edges: edge.status === 'REJECTED'
            ? map.edges.filter((e) => e.id !== edge.id)
            : map.edges.map((e) => (e.id === edge.id ? edge : e)),
        });
    },
  });
}

export function useDeleteEdge(wid: string) {
  return useMapMutation(wid, (id: string) => del(`${ws(wid)}/edges/${id}`));
}

export function useCreateTopic(wid: string) {
  return useMapMutation(wid, (body: { name: string; color?: string }) => post<Topic>(`${ws(wid)}/topics`, body));
}

export function useCreateTag(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; color?: string }) => post<Tag>(`${ws(wid)}/tags`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.tags(wid) }),
  });
}

export function useSetNodeTags(wid: string) {
  return useMapMutation(
    wid,
    ({ id, tagIds }: { id: string; tagIds: string[] }) => put<NodeDetail>(`${ws(wid)}/nodes/${id}/tags`, { tagIds }),
    (args) => args.id,
  );
}

export function useAddNote(wid: string) {
  return useMapMutation(
    wid,
    ({ nodeId, ...body }: { nodeId: string; kind: NoteKind; body: string; quote?: string }) =>
      post<Note>(`${ws(wid)}/nodes/${nodeId}/notes`, body),
    (args) => args.nodeId,
  );
}

export function useUpdateNote(wid: string) {
  return useMapMutation(
    wid,
    ({ id, body }: { id: string; nodeId: string; body: string }) => patch<Note>(`${ws(wid)}/notes/${id}`, { body }),
    (args) => args.nodeId,
  );
}

export function useDeleteNote(wid: string) {
  return useMapMutation(wid, ({ id }: { id: string; nodeId: string }) => del(`${ws(wid)}/notes/${id}`),
    (args) => args.nodeId);
}
