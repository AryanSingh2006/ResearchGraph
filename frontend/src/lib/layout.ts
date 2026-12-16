import type { NodeSummary, Topic } from '../api/types';

// 220 rather than the 240 in DESIGN.md (range 200 to 320): maps saved so far were laid out for 220
export const NODE_WIDTH = 220;
// tall enough for a two-line title, two lines of summary and the meta row
export const NODE_HEIGHT = 120;
const GAP_X = 40;
const GAP_Y = 40;
const COLUMNS = 3;
const PADDING = 28;

export interface Point {
  x: number;
  y: number;
}

// exact match only: new nodes all start at exactly 0,0, while a node the user dropped close to another one must
// stay where it was dropped instead of setting off the automatic layout
const key = (n: Pick<NodeSummary, 'posX' | 'posY'>) => `${n.posX}:${n.posY}`;

/** Nodes that sit exactly on top of another node (new nodes all start at 0,0). */
export function overlapping(nodes: NodeSummary[]): Set<string> {
  const byPosition = new Map<string, string[]>();
  for (const n of nodes) {
    const k = key(n);
    byPosition.set(k, [...(byPosition.get(k) ?? []), n.id]);
  }
  const result = new Set<string>();
  byPosition.forEach((ids) => ids.length > 1 && ids.forEach((id) => result.add(id)));
  return result;
}

/**
 * Positions for the canvas: nodes with their own place keep it; overlapping ones are laid out in a grid,
 * one block per topic (no topic last), to the right of the placed nodes.
 */
export function placeNodes(nodes: NodeSummary[], topics: Topic[]): Map<string, Point> {
  const clash = overlapping(nodes);
  const positions = new Map<string, Point>();
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  for (const n of nodes) {
    if (!clash.has(n.id)) {
      positions.set(n.id, { x: n.posX, y: n.posY });
      maxX = Math.max(maxX, n.posX + NODE_WIDTH);
      minY = Math.min(minY, n.posY);
    }
  }
  const startX = Number.isFinite(maxX) ? maxX + 2 * GAP_X + PADDING : PADDING;
  const startY = Number.isFinite(minY) ? minY : PADDING;

  const order = [...topics.map((t) => t.id), null];
  let blockX = startX;
  for (const topicId of order) {
    const members = nodes.filter((n) => clash.has(n.id) && (n.topicId ?? null) === topicId);
    if (members.length === 0) {
      continue;
    }
    const columns = Math.min(COLUMNS, members.length);
    members.forEach((n, i) => {
      positions.set(n.id, {
        x: blockX + (i % columns) * (NODE_WIDTH + GAP_X),
        y: startY + Math.floor(i / columns) * (NODE_HEIGHT + GAP_Y),
      });
    });
    blockX += columns * (NODE_WIDTH + GAP_X) + 2 * PADDING + GAP_X;
  }
  return positions;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The background box of each topic: the bounding box of its members plus room for the name. */
export function topicBoxes(nodes: NodeSummary[], positions: Map<string, Point>): Map<string, Box> {
  const boxes = new Map<string, Box>();
  const bounds = new Map<string, { x1: number; y1: number; x2: number; y2: number }>();
  for (const n of nodes) {
    const p = positions.get(n.id);
    if (!n.topicId || !p) {
      continue;
    }
    const b = bounds.get(n.topicId);
    bounds.set(n.topicId, {
      x1: Math.min(b?.x1 ?? p.x, p.x),
      y1: Math.min(b?.y1 ?? p.y, p.y),
      x2: Math.max(b?.x2 ?? p.x + NODE_WIDTH, p.x + NODE_WIDTH),
      y2: Math.max(b?.y2 ?? p.y + NODE_HEIGHT, p.y + NODE_HEIGHT),
    });
  }
  bounds.forEach((b, id) => boxes.set(id, {
    x: b.x1 - PADDING,
    y: b.y1 - PADDING - 22,
    width: b.x2 - b.x1 + 2 * PADDING,
    height: b.y2 - b.y1 + 2 * PADDING + 22,
  }));
  return boxes;
}

/**
 * Topic frames while nodes are being dragged: a frame keeps the shape it had before the drag instead of stretching
 * after the dragged node, so dragging a node out shows the frame staying behind. When every member of a topic is
 * dragged, the whole frame goes with them.
 */
export function frameBoxes(
  nodes: NodeSummary[], positions: Map<string, Point>, dragging: Set<string>, before: Map<string, Point>,
): Map<string, Box> {
  if (dragging.size === 0) {
    return topicBoxes(nodes, positions);
  }
  const stays = new Set<string>();
  for (const n of nodes) {
    if (n.topicId && !dragging.has(n.id)) stays.add(n.topicId);
  }
  const frozen = new Map(positions);
  for (const n of nodes) {
    const old = before.get(n.id);
    if (dragging.has(n.id) && n.topicId && stays.has(n.topicId) && old) frozen.set(n.id, old);
  }
  return topicBoxes(nodes, frozen);
}

const center = (p: Point): Point => ({ x: p.x + NODE_WIDTH / 2, y: p.y + NODE_HEIGHT / 2 });

/** The topic whose frame contains the point; the smallest one when frames overlap. */
export function topicAt(boxes: Map<string, Box>, point: Point): string | null {
  let best: string | null = null;
  let bestArea = Number.POSITIVE_INFINITY;
  boxes.forEach((b, id) => {
    const inside = point.x >= b.x && point.x <= b.x + b.width && point.y >= b.y && point.y <= b.y + b.height;
    if (inside && b.width * b.height < bestArea) {
      best = id;
      bestArea = b.width * b.height;
    }
  });
  return best;
}

/**
 * Topic changes after a drop, like frames in a drawing tool: a node dropped inside another topic's frame joins it,
 * a node dropped outside the frame its topic had before the drag leaves the topic. Only changed nodes are returned
 * (null = no topic).
 */
export function topicsAfterDrop(
  nodes: NodeSummary[], after: Map<string, Point>, moved: Set<string>, before: Map<string, Point>,
): Map<string, string | null> {
  const frames = frameBoxes(nodes, after, moved, before);
  const changes = new Map<string, string | null>();
  for (const n of nodes) {
    const p = after.get(n.id);
    if (!moved.has(n.id) || !p) {
      continue;
    }
    const target = topicAt(frames, center(p));
    if (target && target !== n.topicId) {
      changes.set(n.id, target);
    } else if (!target && n.topicId) {
      changes.set(n.id, null);
    }
  }
  return changes;
}

/** A topic's members plus everything linked to them, for the focused topic view. */
export function topicNeighbourhood(topicId: string, nodes: NodeSummary[], edges: { sourceId: string; targetId: string }[]): Set<string> {
  const members = new Set(nodes.filter((n) => n.topicId === topicId).map((n) => n.id));
  const result = new Set(members);
  for (const e of edges) {
    if (members.has(e.sourceId)) result.add(e.targetId);
    if (members.has(e.targetId)) result.add(e.sourceId);
  }
  return result;
}
