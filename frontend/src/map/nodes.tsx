import { Handle, type Node, type NodeProps, Position } from '@xyflow/react';
import type { NodeSummary, Tag } from '../api/types';
import { label, NODE_COLORS } from '../lib/format';
import { NODE_HEIGHT, NODE_WIDTH } from '../lib/layout';

export type ResearchNodeData = { node: NodeSummary; tags: Tag[] };
export type ResearchFlowNode = Node<ResearchNodeData, 'research'>;

export function Importance({ value }: { value: number }) {
  if (value <= 0) return null;
  return (
    <span className="inline-flex items-end gap-[2px]" title={`Importance ${value} of 5`} aria-label={`Importance ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`w-[3px] rounded-full ${i <= value ? 'bg-accent' : 'bg-surface-3'}`} style={{ height: 4 + i * 1.5 }} />
      ))}
    </span>
  );
}

/**
 * One handle per side. The canvas runs in loose connection mode, so a link can start or end at any of them;
 * where the line is drawn is worked out from the node positions anyway (see edges.tsx).
 */
function Handles() {
  return (
    <>
      {[Position.Top, Position.Right, Position.Bottom, Position.Left].map((p) => (
        <Handle key={p} id={p} type="source" position={p} className="rg-handle" />
      ))}
    </>
  );
}

export function ResearchNode({ data, selected }: NodeProps<ResearchFlowNode>) {
  const { node, tags } = data;
  const color = NODE_COLORS[node.type] ?? NODE_COLORS.PAGE;
  return (
    <div
      className={`group relative overflow-hidden rounded-xl border bg-surface text-left transition-[box-shadow,border-color] duration-150 ${selected ? 'border-accent shadow-card ring-3 ring-ring' : 'border-border shadow-xs hover:border-border-strong hover:shadow-card'}`}
      style={{ width: NODE_WIDTH, minHeight: NODE_HEIGHT }}
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{ background: color }} />
      <Handles />
      <div className="py-2.5 pl-3.5 pr-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-fg-subtle">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
            {label(node.type)}
          </span>
          <Importance value={node.importance} />
        </div>
        <p className="line-clamp-2 text-[13px] font-medium leading-snug text-fg">{node.title}</p>
        {node.summary && <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-fg-subtle">{node.summary}</p>}
        {tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {tags.slice(0, 4).map((t) => (
              <span key={t.id} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-px text-[10px] text-fg-muted ring-1 ring-inset ring-border">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: t.color ?? 'var(--rg-fg-faint)' }} />
                {t.name}
              </span>
            ))}
            {tags.length > 4 && <span className="px-1 text-[10px] text-fg-subtle">+{tags.length - 4}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

// topic colours are CSS variables, so transparency is mixed in rather than appended as hex alpha
const mix = (colour: string, percent: number) => `color-mix(in srgb, ${colour} ${percent}%, transparent)`;

export type TopicNodeData = {
  name: string;
  color: string;
  width: number;
  height: number;
  /** A dragged node is over this frame and would join the topic. */
  dropTarget: boolean;
  /** A dragged member is outside this frame and would leave the topic. */
  leaving: boolean;
  canEdit: boolean;
};
export type TopicFlowNode = Node<TopicNodeData, 'topic'>;

/** Frame around a topic's nodes. Dragging the name moves the whole topic; a node dropped inside joins it. */
export function TopicGroupNode({ data }: NodeProps<TopicFlowNode>) {
  const { color, dropTarget, leaving } = data;
  return (
    <div
      className={`rounded-2xl border transition-[background-color,border-color] duration-150 ${dropTarget ? 'border-solid' : 'border-dashed'}`}
      style={{
        width: data.width,
        height: data.height,
        borderColor: dropTarget ? color : leaving ? 'var(--rg-warning)' : mix(color, 40),
        background: dropTarget ? mix(color, 12) : leaving ? 'transparent' : mix(color, 5),
      }}
    >
      <span className={`topic-handle ml-3 mt-2 inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${data.canEdit ? 'cursor-grab active:cursor-grabbing' : ''}`}
        title={data.canEdit ? 'Drag to move the whole topic' : undefined}
        style={{ color, background: mix(color, 10) }}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
        {data.name}
      </span>
      {leaving && (
        <span className="ml-1.5 inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium text-warning animate-fade-in"
          style={{ background: 'color-mix(in srgb, var(--rg-warning) 14%, transparent)' }}>
          Drop to take out
        </span>
      )}
    </div>
  );
}
