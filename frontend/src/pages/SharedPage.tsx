import { type ReactNode, useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSharedWorkspace } from '../api/share';
import type { MapSnapshot, NodeSummary } from '../api/types';
import { CloseIcon, ExternalIcon, GraphIcon, ListIcon, LogoMark } from '../components/icons';
import ThemeToggle from '../components/ThemeToggle';
import { Badge, EmptyState, IconButton, Skeleton, Tabs } from '../components/ui';
import { label, NODE_COLORS } from '../lib/format';
import { WorkspaceContext, type WorkspaceInfo } from '../lib/workspaceContext';
import GraphView from '../map/GraphView';
import ListView from '../map/ListView';
import { Importance } from '../map/nodes';
import { useUiStore, type View } from '../store/uiStore';

const VIEWS: { id: View; label: string; icon: ReactNode }[] = [
  { id: 'graph', label: 'Graph', icon: <GraphIcon size={14} /> },
  { id: 'list', label: 'List', icon: <ListIcon size={14} /> },
];

/** Public read-only view of a workspace, opened through a share link. No login. */
export default function SharedPage() {
  const { token = '' } = useParams();
  const shared = useSharedWorkspace(token);
  const ui = useUiStore();
  const reset = useUiStore((s) => s.reset);

  useEffect(() => {
    reset(window.matchMedia?.('(min-width: 768px)').matches ? 'graph' : 'list');
  }, [token, reset]);

  // suggestions the team has not looked at yet are not part of what they share
  const map = useMemo<MapSnapshot | null>(() => shared.data ? {
    ...shared.data.map,
    edges: shared.data.map.edges.filter((e) => e.status === 'ACCEPTED'),
  } : null, [shared.data]);
  const info = useMemo<WorkspaceInfo | null>(() => shared.data ? {
    wid: shared.data.workspaceId,
    role: 'VIEWER',
    canEdit: false,
  } : null, [shared.data]);

  if (shared.isError) {
    return (
      <Shell>
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState icon={<GraphIcon size={20} />} title="This link does not work">
            It may have expired or been revoked by the owner. Ask them for a new link.
          </EmptyState>
        </div>
      </Shell>
    );
  }
  if (!shared.data || !map || !info) {
    return <Shell><div className="space-y-3 p-6"><Skeleton className="h-8 w-64" /><Skeleton className="h-96" /></div></Shell>;
  }

  const view = ui.view === 'list' ? 'list' : 'graph';
  const open = ui.openNodeId ? map.nodes.find((n) => n.id === ui.openNodeId) : undefined;

  return (
    <WorkspaceContext.Provider value={info}>
      <Shell title={shared.data.name}>
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-surface px-3">
          <Tabs variant="segmented" label="Map view" value={view} onChange={ui.setView}
            items={VIEWS.map((v) => ({ id: v.id, label: v.label, icon: v.icon }))} />
          {shared.data.description && (
            <p className="hidden min-w-0 truncate text-[13px] text-fg-subtle md:block">{shared.data.description}</p>
          )}
          <span className="ml-auto shrink-0 text-xs tabular-nums text-fg-subtle">
            {map.nodes.length} nodes<span className="mx-1.5 text-fg-faint">/</span>{map.edges.length} {map.edges.length === 1 ? 'link' : 'links'}
          </span>
        </div>
        <div className="relative min-h-0 flex-1 bg-bg">
          {view === 'graph' ? <GraphView map={map} tags={[]} /> : <ListView map={map} tags={[]} />}
          {open && <NodePanel node={open} map={map} onClose={() => ui.openNode(null)} />}
        </div>
      </Shell>
    </WorkspaceContext.Provider>
  );
}

function Shell({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-surface px-4">
        <Link to="/" aria-label="ResearchGraph"><LogoMark size={26} /></Link>
        {title && <h1 className="min-w-0 truncate font-semibold text-fg">{title}</h1>}
        <Badge tone="neutral">Read-only</Badge>
        <ThemeToggle className="ml-auto" />
      </header>
      {children}
    </div>
  );
}

function NodePanel({ node, map, onClose }: { node: NodeSummary; map: MapSnapshot; onClose: () => void }) {
  const titles = new Map(map.nodes.map((n) => [n.id, n.title]));
  const topic = map.topics.find((t) => t.id === node.topicId);
  const links = map.edges.flatMap((e) => {
    const name = e.label ?? label(e.type).toLowerCase();
    if (e.sourceId === node.id) return [{ id: e.id, text: `${name} -> ${titles.get(e.targetId) ?? 'removed node'}` }];
    if (e.targetId === node.id) return [{ id: e.id, text: `${titles.get(e.sourceId) ?? 'removed node'} ${name} this` }];
    return [];
  });

  return (
    <aside aria-label="Node details"
      className="absolute inset-x-0 bottom-0 z-30 max-h-[70%] overflow-y-auto border-t border-border bg-elevated p-4 shadow-pop md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-96 md:border-l md:border-t-0">
      <div className="flex items-start gap-2">
        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: NODE_COLORS[node.type] }} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{label(node.type)}</p>
          <h2 className="break-words text-[15px] font-semibold text-fg">{node.title}</h2>
        </div>
        <IconButton size="sm" aria-label="Close" onClick={onClose}><CloseIcon size={15} /></IconButton>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-fg-muted">
        {topic && <Badge tone="neutral">{topic.name}</Badge>}
        <Importance value={node.importance} />
      </div>
      {node.url && (
        <a href={node.url} target="_blank" rel="noopener noreferrer"
          className="mt-3 inline-flex max-w-full items-center gap-1.5 text-[13px] text-accent-text hover:underline">
          <span className="truncate">{node.url}</span><ExternalIcon size={13} className="shrink-0" />
        </a>
      )}
      {node.summary && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-fg">{node.summary}</p>}
      {links.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-fg-subtle">Links</h3>
          <ul className="mt-1.5 space-y-1 text-[13px] text-fg">
            {links.map((l) => <li key={l.id}>{l.text}</li>)}
          </ul>
        </div>
      )}
    </aside>
  );
}
