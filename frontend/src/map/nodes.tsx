import { Handle, type Node, type NodeProps, Position, useViewportStore, type ViewportStore } from '@xyflow/react';
import { type CSSProperties, memo } from 'react';
import type { NodeSummary, Tag } from '../api/types';
import { StarIcon } from '../components/icons';
import TypeTile from '../components/TypeTile';
import { label, NODE_COLORS, timeAgo } from '../lib/format';
import { NODE_HEIGHT, NODE_WIDTH } from '../lib/layout';
import { useZoomLevel } from './zoom';

export type ResearchNodeData = { node: NodeSummary; tags: Tag[] };
export type ResearchFlowNode = Node<ResearchNodeData, 'research'>;

/** Importance 2 and up shows a small star; 0 and 1 show nothing, so most rows stay quiet. */
export function Importance({ value }: { value: number }) {
  if (value < 2) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 text-warning" title={`Importance ${value} of 5`}>
      <StarIcon size={12} fill="currentColor" strokeWidth={1.4} />
      <span className="sr-only">Importance {value} of 5</span>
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

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function NodeCard({ data, selected, dragging }: NodeProps<ResearchFlowNode>) {
  const { node, tags } = data;
  const level = useZoomLevel();
  const colour = NODE_COLORS[node.type] ?? NODE_COLORS.PAGE;
  const state = `${selected ? 'rg-card-selected' : ''} ${dragging ? 'rg-card-dragging' : ''}`;

  if (level === 'far') {
    // too small to read: a block in the type colour keeps the shape of the map, the topic names carry the words
    return (
      <div className={`rg-card rg-card-far ${state}`} aria-label={`${label(node.type)}: ${node.title}`}
        style={{ width: NODE_WIDTH, height: NODE_HEIGHT, '--rg-type': colour } as CSSProperties}>
        <Handles />
      </div>
    );
  }

  if (level === 'mid') {
    return (
      <div className={`rg-card flex items-start gap-3 p-3 ${state}`} title={node.title} data-demo="node"
        style={{ width: NODE_WIDTH, height: NODE_HEIGHT }}>
        <Handles />
        <TypeTile type={node.type} size={28} />
        <p className="line-clamp-2 min-w-0 break-words text-[19px] font-medium leading-[1.25] tracking-[-0.01em] text-fg">{node.title}</p>
      </div>
    );
  }

  // the source says more than the time for a link; nodes without one show when they last changed
  const meta = `${label(node.type)} · ${hostOf(node.url) ?? timeAgo(node.updatedAt)}`;
  return (
    <div className={`rg-card flex flex-col p-3 ${state}`} data-demo="node" style={{ width: NODE_WIDTH, height: NODE_HEIGHT }}>
      <Handles />
      <div className="flex min-h-0 items-start gap-2.5">
        <TypeTile type={node.type} />
        <p className="line-clamp-2 min-w-0 break-words text-node-title text-fg" title={node.title}>{node.title}</p>
      </div>
      {node.summary && (
        <p className="mt-0.5 line-clamp-2 min-w-0 break-words pl-[34px] text-caption text-fg-muted" title={node.summary}>
          {node.summary}
        </p>
      )}
      <div className="mt-auto flex items-center gap-1.5 pl-[34px] text-caption text-fg-subtle">
        <span className="min-w-0 truncate">{meta}</span>
        <Importance value={node.importance} />
        {tags.length > 0 && (
          <span className="ml-auto flex shrink-0 items-center gap-1">
            <span className="inline-flex h-5 max-w-[84px] items-center gap-1 rounded bg-surface-3 px-1.5 text-fg-muted">
              <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: tags[0]!.color ?? 'var(--rg-fg-faint)' }} />
              <span className="truncate">{tags[0]!.name}</span>
            </span>
            {tags.length > 1 && <span className="text-micro tabular-nums" title={tags.slice(1).map((t) => t.name).join(', ')}>+{tags.length - 1}</span>}
          </span>
        )}
      </div>
    </div>
  );
}

// React Flow hands every node new props while another node is dragged; the card only changes with its own data
export const ResearchNode = memo(NodeCard, (a, b) => a.data === b.data && a.selected === b.selected && a.dragging === b.dragging);

// topic colours are CSS variables, so transparency is mixed in rather than appended as hex alpha
const mix = (colour: string, percent: number) => `color-mix(in srgb, ${colour} ${percent}%, transparent)`;

export type TopicNodeData = {
  name: string;
  color: string;
  count: number;
  width: number;
  height: number;
  /** A dragged node is over this frame and would join the topic. */
  dropTarget: boolean;
  /** A dragged member is outside this frame and would leave the topic. */
  leaving: boolean;
  canEdit: boolean;
};
export type TopicFlowNode = Node<TopicNodeData, 'topic'>;

// zoomed out, the topic name grows against the zoom so it stays about 13px on screen; it then sits above the frame,
// where it does not cover the first row. Quarter steps keep re-renders rare (and there are only a few topics).
const LABEL_FROM = 0.9;
const labelScale = (s: ViewportStore) => {
  const zoom = s.transform[2];
  return zoom >= LABEL_FROM ? 1 : Math.round(Math.min(LABEL_FROM / zoom, 6) * 4) / 4;
};

/** Frame around a topic's nodes. Dragging the name moves the whole topic; a node dropped inside joins it. */
function TopicFrame({ data }: NodeProps<TopicFlowNode>) {
  const { color, dropTarget, leaving } = data;
  const scale = useViewportStore(labelScale);
  return (
    <div className={`rg-topic relative ${dropTarget ? 'rg-topic-target' : leaving ? 'rg-topic-leaving' : ''}`}
      style={{ width: data.width, height: data.height }}>
      <div className={`flex items-center gap-2 ${scale === 1 ? 'px-4 pt-2.5' : 'absolute bottom-full left-0 origin-bottom-left px-1 pb-1.5'}`}
        // never wider than its own frame, or neighbouring topic names run into each other when zoomed far out
        style={scale === 1 ? undefined : { transform: `scale(${scale})`, maxWidth: data.width / scale }}>
        <span className={`topic-handle inline-flex min-w-0 items-center gap-2 rounded-md py-0.5 ${data.canEdit ? 'cursor-grab active:cursor-grabbing' : ''}`}
          title={data.canEdit ? 'Drag to move the whole topic' : undefined}>
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 0 3px ${mix(color, 18)}` }} />
          <span className="truncate text-label text-fg-muted">{data.name}</span>
          <span className="text-caption tabular-nums text-fg-subtle">{data.count}</span>
        </span>
        {leaving && (
          <span className="inline-flex h-5 items-center rounded-full bg-warning-soft px-2 text-micro text-warning-text animate-fade-in">
            Drop to take out
          </span>
        )}
      </div>
    </div>
  );
}

export const TopicGroupNode = memo(TopicFrame);
