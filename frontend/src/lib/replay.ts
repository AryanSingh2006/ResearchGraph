import type { Edge, EdgeStatus, Json, MapSnapshot, NodeSummary, NodeType, TimelineEvent, Topic } from '../api/types';

const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const num = (value: unknown): number | null => (typeof value === 'number' ? value : null);
const has = (payload: Json, key: string) => Object.prototype.hasOwnProperty.call(payload, key);

/**
 * The map as it was after the first `upTo` events (0 = before anything happened, events.length = now).
 *
 * The log does not store everything a node has: NODE_CREATED has no position and no summary. A node is drawn at the
 * last position an event gave it; before its first move it sits where it is on the map today, or at 0,0 if it was
 * deleted (the canvas lays out nodes that share 0,0). Rejected links are left out, as on the live map.
 */
export function replay(events: TimelineEvent[], upTo: number, currentMap: MapSnapshot): MapSnapshot {
  const nodes = new Map<string, NodeSummary>();
  const edges = new Map<string, Edge>();
  const topics = new Map<string, Topic>();
  const today = new Map(currentMap.nodes.map((n) => [n.id, n]));

  for (const event of events.slice(0, Math.max(0, upTo))) {
    const id = event.entityId;
    const p = event.payload ?? {};
    if (!id) continue;
    switch (event.eventType) {
      case 'NODE_CREATED': {
        const now = today.get(id);
        nodes.set(id, {
          id,
          type: (str(p.type) ?? 'PAGE') as NodeType,
          title: str(p.title) ?? 'Untitled',
          url: str(p.url),
          summary: null,
          metadata: {},
          posX: now?.posX ?? 0,
          posY: now?.posY ?? 0,
          importance: 0,
          topicId: str(p.topicId) !== null && topics.has(str(p.topicId)!) ? str(p.topicId) : null,
          tagIds: [],
          createdAt: event.createdAt,
          updatedAt: event.createdAt,
        });
        break;
      }
      case 'NODE_UPDATED': {
        const node = nodes.get(id);
        if (!node) break;
        const next = { ...node, updatedAt: event.createdAt };
        if (str(p.title)) next.title = str(p.title)!;
        if (has(p, 'url')) next.url = str(p.url);
        if (has(p, 'summary')) next.summary = str(p.summary);
        if (num(p.importance) !== null) next.importance = num(p.importance)!;
        if (num(p.posX) !== null) next.posX = num(p.posX)!;
        if (num(p.posY) !== null) next.posY = num(p.posY)!;
        if (has(p, 'topicId')) {
          const topicId = str(p.topicId);
          next.topicId = topicId && topics.has(topicId) ? topicId : null;
        }
        if (p.metadata && typeof p.metadata === 'object') next.metadata = p.metadata as Json;
        nodes.set(id, next);
        break;
      }
      case 'NODE_TAGS_SET': {
        const node = nodes.get(id);
        if (node && Array.isArray(p.tagIds)) nodes.set(id, { ...node, tagIds: p.tagIds.filter((t): t is string => typeof t === 'string') });
        break;
      }
      case 'NODE_DELETED':
        nodes.delete(id);
        // the database removes a node's links with it, without events of their own
        for (const [edgeId, e] of edges) {
          if (e.sourceId === id || e.targetId === id) edges.delete(edgeId);
        }
        break;
      case 'EDGE_CREATED': {
        const sourceId = str(p.sourceId);
        const targetId = str(p.targetId);
        if (!sourceId || !targetId || !nodes.has(sourceId) || !nodes.has(targetId)) break;
        const status = (str(p.status) ?? 'ACCEPTED') as EdgeStatus;
        if (status === 'REJECTED') break;
        edges.set(id, {
          id, sourceId, targetId,
          type: str(p.type) ?? 'RELATED',
          label: str(p.label),
          reason: str(p.reason),
          status,
          createdByAgent: event.actor?.kind === 'AGENT' ? event.actor.id : null,
          createdAt: event.createdAt,
          updatedAt: event.createdAt,
        });
        break;
      }
      case 'EDGE_UPDATED': {
        const edge = edges.get(id);
        if (!edge) break;
        const next = { ...edge, updatedAt: event.createdAt };
        if (str(p.type)) next.type = str(p.type)!;
        if (has(p, 'label')) next.label = str(p.label);
        if (has(p, 'reason')) next.reason = str(p.reason);
        edges.set(id, next);
        break;
      }
      case 'EDGE_ACCEPTED': {
        const edge = edges.get(id);
        if (edge) edges.set(id, { ...edge, status: 'ACCEPTED', updatedAt: event.createdAt });
        break;
      }
      case 'EDGE_REJECTED':
      case 'EDGE_DELETED':
        edges.delete(id);
        break;
      case 'TOPIC_CREATED':
        topics.set(id, { id, name: str(p.name) ?? 'Topic', color: str(p.color), createdAt: event.createdAt });
        break;
      case 'TOPIC_UPDATED': {
        const topic = topics.get(id);
        if (!topic) break;
        topics.set(id, { ...topic, ...(str(p.name) ? { name: str(p.name)! } : {}), ...(has(p, 'color') ? { color: str(p.color) } : {}) });
        break;
      }
      case 'TOPIC_DELETED':
        topics.delete(id);
        // the nodes stay on the map, without a topic
        for (const [nodeId, n] of nodes) {
          if (n.topicId === id) nodes.set(nodeId, { ...n, topicId: null });
        }
        break;
      default:
        // tags and notes do not change the map itself
        break;
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()], topics: [...topics.values()] };
}

/** Nodes to highlight for an event: the node it added or changed, or both ends of a new or accepted link. */
export function touchedNodes(event: TimelineEvent | undefined): Set<string> {
  if (!event?.entityId) return new Set();
  switch (event.eventType) {
    case 'NODE_CREATED':
    case 'NODE_UPDATED':
    case 'NODE_TAGS_SET':
      return new Set([event.entityId]);
    case 'EDGE_CREATED':
    case 'EDGE_ACCEPTED':
      return new Set([str(event.payload.sourceId), str(event.payload.targetId)].filter((x): x is string => !!x));
    default:
      return new Set();
  }
}

/** What describe() needs to put names on ids: the map just before the event, and who is reading. */
export interface Names {
  nodes: Map<string, string>;
  topics: Map<string, string>;
  edges: Map<string, { sourceId: string; targetId: string; type: string }>;
  /** The signed-in user's id, so their own changes read "You ...". */
  me: string | null;
}

export function namesFrom(map: MapSnapshot, me: string | null = null): Names {
  return {
    nodes: new Map(map.nodes.map((n) => [n.id, n.title])),
    topics: new Map(map.topics.map((t) => [t.id, t.name])),
    edges: new Map(map.edges.map((e) => [e.id, e])),
    me,
  };
}

const NODE_WORDS: Record<string, string> = {
  PAGE: 'page', PAPER: 'paper', DATASET: 'dataset', CODE: 'code', NOTE: 'note', QUESTION: 'question', RESULT: 'result',
};

function linkVerb(type: string | null | undefined): string {
  if (!type || type === 'RELATED') return 'is related to';
  return type.toLowerCase().replace(/_/g, ' ');
}

/** The change in one line of plain words, e.g. "Linker suggested a link: A supports B". */
export function describe(event: TimelineEvent, names: Names): string {
  const p = event.payload ?? {};
  const who = event.actor
    ? (event.actor.id === names.me ? 'You' : event.actor.name ?? (event.actor.kind === 'AGENT' ? 'An agent' : 'Someone'))
    : 'Someone';
  const id = event.entityId ?? '';
  const node = (nodeId: unknown, fallback = 'a node') =>
    (typeof nodeId === 'string' && names.nodes.get(nodeId)) || fallback;
  const topic = (topicId: unknown) => (typeof topicId === 'string' && names.topics.get(topicId)) || 'a topic';
  const link = (type?: string | null) => {
    const known = names.edges.get(id);
    const sourceId = str(p.sourceId) ?? known?.sourceId;
    const targetId = str(p.targetId) ?? known?.targetId;
    return `${node(sourceId)} ${linkVerb(type ?? known?.type)} ${node(targetId)}`;
  };

  switch (event.eventType) {
    case 'NODE_CREATED': {
      const what = `the ${NODE_WORDS[str(p.type) ?? ''] ?? 'node'} ${str(p.title) ?? ''}`.trim();
      return `${who} ${p.source === 'import' ? 'imported' : 'added'} ${what}`;
    }
    case 'NODE_UPDATED': {
      const title = node(id, str(p.title) ?? 'a node');
      if (has(p, 'topicId')) {
        return p.topicId ? `${who} moved ${title} into ${topic(p.topicId)}` : `${who} took ${title} out of its topic`;
      }
      if (str(p.title)) return `${who} renamed ${title} to ${str(p.title)}`;
      if (has(p, 'summary')) return p.summary ? `${who} summarised ${title}` : `${who} cleared the summary of ${title}`;
      if (num(p.importance) !== null) return `${who} set the importance of ${title} to ${num(p.importance)}`;
      if (has(p, 'url')) return `${who} changed the link of ${title}`;
      if (has(p, 'posX') || has(p, 'posY')) return `${who} moved ${title}`;
      return `${who} edited ${title}`;
    }
    case 'NODE_DELETED':
      return `${who} deleted ${str(p.title) ?? node(id)}`;
    case 'NODE_TAGS_SET':
      return `${who} changed the tags of ${node(id)}`;
    case 'EDGE_CREATED':
      return p.status === 'SUGGESTED'
        ? `${who} suggested a link: ${link(str(p.type))}`
        : `${who} added a link: ${link(str(p.type))}`;
    case 'EDGE_UPDATED':
      return `${who} edited the link ${link(str(p.type))}`;
    case 'EDGE_ACCEPTED':
      return `${who} accepted the link ${link()}`;
    case 'EDGE_REJECTED':
      return `${who} rejected the suggested link ${link()}`;
    case 'EDGE_DELETED':
      return `${who} removed the link ${link()}`;
    case 'TOPIC_CREATED':
      return `${who} created the topic ${str(p.name) ?? ''}`.trim();
    case 'TOPIC_UPDATED':
      return str(p.name)
        ? `${who} renamed the topic ${topic(id)} to ${str(p.name)}`
        : `${who} changed the colour of ${topic(id)}`;
    case 'TOPIC_DELETED':
      return `${who} deleted the topic ${str(p.name) ?? topic(id)}`;
    case 'TAG_CREATED':
      return `${who} created the tag ${str(p.name) ?? ''}`.trim();
    case 'TAG_DELETED':
      return `${who} deleted the tag ${str(p.name) ?? ''}`.trim();
    case 'NOTE_CREATED': {
      const kind = p.kind === 'HIGHLIGHT' ? 'a highlight' : p.kind === 'COMMENT' ? 'a comment' : 'a note';
      return `${who} added ${kind} to ${node(p.nodeId)}`;
    }
    case 'NOTE_UPDATED':
      return `${who} edited a note on ${node(p.nodeId)}`;
    case 'NOTE_DELETED':
      return `${who} deleted a note on ${node(p.nodeId)}`;
    default:
      return `${who} changed the map`;
  }
}
