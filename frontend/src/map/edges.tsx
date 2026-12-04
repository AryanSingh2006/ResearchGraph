import {
  BaseEdge, type Edge, EdgeLabelRenderer, type EdgeProps, getBezierPath, type InternalNode, Position, useInternalNode, useReactFlow,
} from '@xyflow/react';
import type { Edge as MapEdge } from '../api/types';
import { CheckIcon, CloseIcon, SparkleIcon, TrashIcon } from '../components/icons';
import { NODE_HEIGHT, NODE_WIDTH } from '../lib/layout';
import { useUiStore } from '../store/uiStore';
import { useZoomLevel } from './zoom';

export type LinkEdgeData = {
  edge: MapEdge;
  canEdit: boolean;
  onDecide: (id: string, accept: boolean) => void;
  /** Selects the link; with Ctrl / Cmd / Shift it is added to (or taken out of) the selection instead. */
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
};
export type LinkFlowEdge = Edge<LinkEdgeData, 'link'>;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Point {
  x: number;
  y: number;
}

function rectOf(node: InternalNode): Rect {
  const { x, y } = node.internals.positionAbsolute;
  return { x, y, w: node.measured.width ?? NODE_WIDTH, h: node.measured.height ?? NODE_HEIGHT };
}

/**
 * Where the line from the centre of the box towards a point leaves the box, and through which side.
 * Links attach there instead of at fixed left / right handles, so they never loop around behind a node.
 */
export function borderPoint(r: Rect, to: Point): Point & { position: Position } {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const dx = to.x - cx;
  const dy = to.y - cy;
  if (dx === 0 && dy === 0) {
    return { x: r.x + r.w, y: cy, position: Position.Right };
  }
  const sx = dx === 0 ? Number.POSITIVE_INFINITY : r.w / 2 / Math.abs(dx);
  const sy = dy === 0 ? Number.POSITIVE_INFINITY : r.h / 2 / Math.abs(dy);
  if (sx < sy) {
    return { x: cx + Math.sign(dx) * (r.w / 2), y: cy + dy * sx, position: dx > 0 ? Position.Right : Position.Left };
  }
  return { x: cx + dx * sy, y: cy + Math.sign(dy) * (r.h / 2), position: dy > 0 ? Position.Bottom : Position.Top };
}

const middle = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

// same control points as React Flow's getBezierPath (curvature 0.25), so points on the drawn curve can be found
const offset = (distance: number) => (distance >= 0 ? 0.5 * distance : 0.25 * 25 * Math.sqrt(-distance));
function control(at: Point & { position: Position }, other: Point): Point {
  switch (at.position) {
    case Position.Left: return { x: at.x - offset(at.x - other.x), y: at.y };
    case Position.Right: return { x: at.x + offset(other.x - at.x), y: at.y };
    case Position.Top: return { x: at.x, y: at.y - offset(at.y - other.y) };
    default: return { x: at.x, y: at.y + offset(other.y - at.y) };
  }
}

export function pointOnCurve(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}

const STEPS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78];

/** First point along the curve, from the middle outwards, where a label of this size does not cover a node; null if none. */
export function freeLabelPoint(points: [Point, Point, Point, Point], size: { w: number; h: number }, boxes: Rect[]): Point | null {
  const covers = (p: Point) => boxes.some((r) => p.x + size.w / 2 > r.x && p.x - size.w / 2 < r.x + r.w
    && p.y + size.h / 2 > r.y && p.y - size.h / 2 < r.y + r.h);
  for (const t of STEPS) {
    const p = pointOnCurve(...points, t);
    if (!covers(p)) return p;
  }
  return null;
}

/** Accepted links are solid; suggested ones are dashed and carry Accept / Reject buttons and the Linker's reason. */
export function LinkEdge(props: EdgeProps<LinkFlowEdge>) {
  const { id, source, target, data, markerEnd, selected } = props;
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  const flow = useReactFlow();
  const level = useZoomLevel();
  const open = useUiStore((s) => s.openEdgeId === id);
  const toggle = useUiStore((s) => s.toggleEdge);
  if (!data || !from || !to) {
    return null;
  }
  const a = rectOf(from);
  const b = rectOf(to);
  const start = borderPoint(a, middle(b));
  const end = borderPoint(b, middle(a));
  const [path, midX, midY] = getBezierPath({
    sourceX: start.x, sourceY: start.y, sourcePosition: start.position,
    targetX: end.x, targetY: end.y, targetPosition: end.position,
  });

  const { edge, canEdit, onDecide, onSelect, onDelete } = data;
  const suggested = edge.status === 'SUGGESTED';
  const text = edge.label || edge.type.toLowerCase().replace(/_/g, ' ');
  // zoomed out the labels would be too small to read and only add noise (and DOM) while panning
  const pinned = selected || open;
  let showLabel = pinned || level === 'near';

  let labelAt: Point = { x: midX, y: midY };
  if (showLabel) {
    // read once, not subscribed: the label moves again whenever its own two nodes move
    const boxes: Rect[] = [];
    for (const n of flow.getNodes()) {
      if (n.type === 'research') boxes.push({ x: n.position.x, y: n.position.y, w: n.measured?.width ?? NODE_WIDTH, h: n.measured?.height ?? NODE_HEIGHT });
    }
    const size = { w: text.length * 6 + (suggested ? 36 : 18), h: 22 };
    const free = freeLabelPoint([start, control(start, end), control(end, start), end], size, boxes);
    // a label never sits on a card: with no room along the line it waits until the link is selected
    if (free) labelAt = free;
    else showLabel = pinned;
  }

  const stroke = selected ? 'var(--rg-accent)' : suggested ? 'var(--rg-warning)' : 'var(--rg-edge)';
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        interactionWidth={18}
        className={selected ? 'rg-edge-selected' : undefined}
        style={{ stroke, strokeWidth: selected ? 2 : 1.5, strokeDasharray: suggested ? '6 4' : undefined }}
      />
      {showLabel && (
        <EdgeLabelRenderer>
          <div
            data-edge-label={id}
            className={`rg-edge-label nodrag nopan pointer-events-auto absolute cursor-pointer ${open ? 'is-open' : ''} ${pinned || suggested ? 'is-pinned' : ''}`}
            // above the nodes (a selected node gets 1000), or a node in the middle of the link hides the buttons;
            // an unfolded label also sits above the other labels
            style={{ transform: `translate(-50%, -50%) translate(${labelAt.x}px, ${labelAt.y}px)`, zIndex: open ? 1002 : 1001 }}
            // the whole label folds and unfolds, not only its title, so a click on the reason closes it again;
            // it also selects the link, so the Delete key works on it
            onClick={(e) => {
              const additive = e.ctrlKey || e.metaKey || e.shiftKey;
              onSelect(id, additive);
              if (!additive) toggle(id);
            }}
          >
            <div className={`border text-micro transition-colors duration-100 ${open && edge.reason
              ? 'rounded-lg border-transparent bg-elevated px-2.5 py-1.5 shadow-float'
              : `rounded-full bg-surface-2 px-2 py-0.5 ${selected ? 'border-accent' : suggested ? 'border-warning-border' : 'border-border'}`}`}>
              <div className="flex h-4 items-center gap-1">
                <button type="button" aria-expanded={edge.reason ? open : undefined} aria-label={suggested ? `Suggested: ${text}` : undefined}
                  className={`inline-flex items-center gap-1 whitespace-nowrap ${suggested ? 'text-warning-text' : 'text-fg-subtle'} hover:text-fg`}
                  title={edge.reason && !open ? edge.reason : undefined}>
                  {suggested && <SparkleIcon size={11} />}
                  {text}
                </button>
                {suggested && canEdit && (
                  <span className="rg-edge-actions -mr-1 ml-0.5 inline-flex gap-0.5">
                    <button type="button" aria-label="Accept link" title="Accept link"
                      className="flex h-5 w-5 items-center justify-center rounded-full text-success-text transition-colors hover:bg-success-soft"
                      onClick={(e) => { e.stopPropagation(); onDecide(edge.id, true); }}><CheckIcon size={12} strokeWidth={2.4} /></button>
                    <button type="button" aria-label="Reject link" title="Reject link"
                      className="flex h-5 w-5 items-center justify-center rounded-full text-fg-subtle transition-colors hover:bg-error-soft hover:text-error-text"
                      onClick={(e) => { e.stopPropagation(); onDecide(edge.id, false); }}><CloseIcon size={12} strokeWidth={2.4} /></button>
                  </span>
                )}
                {canEdit && (selected || open) && (
                  <button type="button" aria-label="Delete link" title="Delete link (Delete)"
                    className="-mr-1 flex h-5 w-5 items-center justify-center rounded-full text-fg-subtle transition-colors hover:bg-error-soft hover:text-error-text animate-fade-in"
                    onClick={(e) => { e.stopPropagation(); onDelete(edge.id); }}><TrashIcon size={11} strokeWidth={2.2} /></button>
                )}
              </div>
              {open && edge.reason && <p className="mt-1 max-w-60 whitespace-normal text-caption text-fg-muted">{edge.reason}</p>}
            </div>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
