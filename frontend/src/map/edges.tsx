import {
  BaseEdge, type Edge, EdgeLabelRenderer, type EdgeProps, getBezierPath, type InternalNode, Position, useInternalNode,
} from '@xyflow/react';
import type { Edge as MapEdge } from '../api/types';
import { CheckIcon, CloseIcon, TrashIcon } from '../components/icons';
import { NODE_HEIGHT, NODE_WIDTH } from '../lib/layout';
import { useUiStore } from '../store/uiStore';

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

function rectOf(node: InternalNode): Rect {
  const { x, y } = node.internals.positionAbsolute;
  return { x, y, w: node.measured.width ?? NODE_WIDTH, h: node.measured.height ?? NODE_HEIGHT };
}

/**
 * Where the line from the centre of the box towards a point leaves the box, and through which side.
 * Links attach there instead of at fixed left / right handles, so they never loop around behind a node.
 */
export function borderPoint(r: Rect, to: { x: number; y: number }): { x: number; y: number; position: Position } {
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

/** Accepted links are solid; suggested ones are dashed and carry Accept / Reject buttons and the Linker's reason. */
export function LinkEdge(props: EdgeProps<LinkFlowEdge>) {
  const { id, source, target, data, markerEnd, selected } = props;
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  const open = useUiStore((s) => s.openEdgeId === id);
  const toggle = useUiStore((s) => s.toggleEdge);
  if (!data || !from || !to) {
    return null;
  }
  const a = rectOf(from);
  const b = rectOf(to);
  const start = borderPoint(a, middle(b));
  const end = borderPoint(b, middle(a));
  const [path, labelX, labelY] = getBezierPath({
    sourceX: start.x, sourceY: start.y, sourcePosition: start.position,
    targetX: end.x, targetY: end.y, targetPosition: end.position,
  });

  const { edge, canEdit, onDecide, onSelect, onDelete } = data;
  const suggested = edge.status === 'SUGGESTED';
  const text = edge.label || edge.type.toLowerCase().replace(/_/g, ' ');
  const stroke = selected ? 'var(--rg-accent)' : suggested ? 'var(--rg-edge-suggested)' : 'var(--rg-edge)';
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        interactionWidth={18}
        style={{ stroke, strokeWidth: selected ? 2.25 : 1.5, strokeDasharray: suggested ? '5 4' : undefined }}
      />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan pointer-events-auto absolute cursor-pointer"
          // above the nodes (a selected node gets 1000), or a node in the middle of the link hides the buttons;
          // an unfolded label also sits above the other labels
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, zIndex: open ? 1002 : 1001 }}
          // the whole label folds and unfolds, not only its title, so a click on the reason closes it again;
          // it also selects the link, so the Delete key works on it
          onClick={(e) => {
            const additive = e.ctrlKey || e.metaKey || e.shiftKey;
            onSelect(id, additive);
            if (!additive) toggle(id);
          }}
        >
          <div className={`border bg-elevated px-2 py-0.5 text-[10px] shadow-xs ${open && edge.reason ? 'rounded-lg' : 'rounded-full'} ${selected ? 'border-accent' : suggested ? 'border-warning-border' : 'border-border'}`}>
            <div className="flex items-center gap-1.5">
              <button type="button" aria-expanded={edge.reason ? open : undefined}
                className={`whitespace-nowrap font-medium ${suggested ? 'text-warning' : 'text-fg-subtle'} hover:text-fg`}
                title={edge.reason && !open ? edge.reason : undefined}>
                {suggested ? `suggested: ${text}` : text}
              </button>
              {suggested && canEdit && (
                <span className="inline-flex gap-0.5">
                  <button type="button" aria-label="Accept link" title="Accept link"
                    className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-accent text-accent-fg transition-transform hover:scale-110"
                    onClick={(e) => { e.stopPropagation(); onDecide(edge.id, true); }}><CheckIcon size={11} strokeWidth={2.6} /></button>
                  <button type="button" aria-label="Reject link" title="Reject link"
                    className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-surface-3 text-fg-muted transition-transform hover:scale-110 hover:text-danger-text"
                    onClick={(e) => { e.stopPropagation(); onDecide(edge.id, false); }}><CloseIcon size={11} strokeWidth={2.6} /></button>
                </span>
              )}
              {canEdit && (selected || open) && (
                <button type="button" aria-label="Delete link" title="Delete link (Delete)"
                  className="flex h-4.5 w-4.5 items-center justify-center rounded-full text-fg-subtle transition-colors hover:bg-danger-soft hover:text-danger-text animate-fade-in"
                  onClick={(e) => { e.stopPropagation(); onDelete(edge.id); }}><TrashIcon size={11} strokeWidth={2.2} /></button>
              )}
            </div>
            {open && edge.reason && <p className="mt-1 max-w-56 whitespace-normal pb-0.5 leading-relaxed text-fg-muted">{edge.reason}</p>}
          </div>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
