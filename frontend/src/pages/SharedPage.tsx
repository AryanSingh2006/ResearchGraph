import { SkipLink } from '../components/AppHeader';
import { type ReactNode, useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSharedWorkspace } from '../api/share';
import type { MapSnapshot, NodeSummary } from '../api/types';
import { ChevronRightIcon, CloseIcon, ExternalIcon, GraphIcon, ListIcon, LogoMark } from '../components/icons';
import ThemeToggle from '../components/ThemeToggle';
import TypeTile from '../components/TypeTile';
import { Badge, buttonClass, EmptyState, IconButton, Skeleton, Tabs } from '../components/ui';
import { label } from '../lib/format';
import { WorkspaceContext, type WorkspaceInfo } from '../lib/workspaceContext';
import GraphView from '../map/GraphView';
import ListView from '../map/ListView';
import { Importance } from '../map/nodes';
import { useUiStore, type View } from '../store/uiStore';

const VIEWS: { id: View; label: string; icon: ReactNode }[] = [
  { id: 'graph', label: 'Graph', icon: <GraphIcon size={14} /> },
  { id: 'list', label: 'List', icon: <ListIcon size={14} /> },
];

// order and wording of the type counts under the description
const TYPE_NAMES: [string, string, string][] = [
  ['QUESTION', 'question', 'questions'],
  ['PAPER', 'paper', 'papers'],
  ['PAGE', 'page', 'pages'],
  ['DATASET', 'dataset', 'datasets'],
  ['CODE', 'code file', 'code files'],
  ['NOTE', 'note', 'notes'],
  ['RESULT', 'result', 'results'],
];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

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
      <Shell readOnly={false}>
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState icon={<GraphIcon size={20} />} title="This link does not work"
            action={<Link to="/" className={`${buttonClass('secondary')} pointer-coarse:h-11`}>Open ResearchGraph</Link>}>
            It may have expired, or the owner turned it off. Ask them for a new link.
          </EmptyState>
        </div>
      </Shell>
    );
  }
  if (!shared.data || !map || !info) {
    return (
      <Shell>
        <div aria-busy="true" className="space-y-2.5 border-b border-border bg-surface px-4 py-4">
          <Skeleton className="h-4 w-full max-w-lg" />
          <Skeleton className="h-3 w-56" />
        </div>
        <div className="flex-1 bg-bg [background-image:radial-gradient(var(--rg-grid)_1px,transparent_1px)] [background-size:24px_24px]" />
      </Shell>
    );
  }

  const view = ui.view === 'list' ? 'list' : 'graph';
  const open = ui.openNodeId ? map.nodes.find((n) => n.id === ui.openNodeId) : undefined;
  const counts = TYPE_NAMES.map(([type, one, many]) => {
    const n = map.nodes.filter((node) => node.type === type).length;
    return { type, n, text: plural(n, one, many) };
  }).filter((c) => c.n > 0);
  const until = shared.data.expiresAt
    ? new Date(shared.data.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  return (
    <WorkspaceContext.Provider value={info}>
      <Shell>
        <div className="shrink-0 border-b border-border bg-surface px-4 pb-3 pt-4 md:pb-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:gap-8">
            <div className="min-w-0 flex-1">
              <h1 className="break-words text-title text-fg">{shared.data.name}</h1>
              {shared.data.description && (
                <p className="mt-1 line-clamp-2 max-w-[72ch] text-body text-fg-muted">{shared.data.description}</p>
              )}
              <ul aria-label="On this map"
                className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-fg-subtle">
                {counts.map((c) => (
                  <li key={c.type} className="inline-flex items-center gap-1.5">
                    <TypeTile type={c.type} size={18} />
                    <span className="tabular-nums">{c.text}</span>
                  </li>
                ))}
                {until && <li>Link open until {until}</li>}
              </ul>
            </div>
            <div className="flex items-center gap-3 max-md:[&_[role=tab]]:h-11 max-md:[&_[role=tab]]:px-4">
              <Tabs variant="segmented" label="Map view" value={view} onChange={ui.setView}
                items={VIEWS.map((v) => ({ id: v.id, label: v.label, icon: v.icon }))} />
              <span className="ml-auto shrink-0 text-caption tabular-nums text-fg-subtle">
                {plural(map.nodes.length, 'node', 'nodes')}<span aria-hidden="true" className="mx-1.5">/</span>{map.edges.length} {map.edges.length === 1 ? 'link' : 'links'}
              </span>
            </div>
          </div>
        </div>
        <div className="relative min-h-0 flex-1 bg-bg">
          {view === 'graph' ? <GraphView map={map} tags={[]} /> : <ListView map={map} tags={[]} />}
          {open && <NodePanel node={open} map={map} onClose={() => ui.openNode(null)} />}
        </div>
      </Shell>
    </WorkspaceContext.Provider>
  );
}

function Shell({ children, readOnly = true }: { children: ReactNode; readOnly?: boolean }) {
  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="relative flex h-14 shrink-0 items-center gap-2 border-b border-border bg-bg px-4 sm:gap-3">
        <SkipLink />
        <Link to="/" aria-label="ResearchGraph home"
          className="-m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-accent">
          <LogoMark size={26} />
        </Link>
        <span className="hidden text-title-sm text-fg sm:inline">ResearchGraph</span>
        {readOnly && <Badge tone="neutral">Read-only</Badge>}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <ThemeToggle className="pointer-coarse:h-11 pointer-coarse:w-11" />
          <Link to="/register" className={`${buttonClass('primary', 'sm')} pointer-coarse:h-11`}>
            Start a map
          </Link>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">{children}</main>
    </div>
  );
}

function NodePanel({ node, map, onClose }: { node: NodeSummary; map: MapSnapshot; onClose: () => void }) {
  const titles = new Map(map.nodes.map((n) => [n.id, n.title]));
  const topic = map.topics.find((t) => t.id === node.topicId);
  const links = map.edges.flatMap((e) => {
    const name = e.label ?? label(e.type).toLowerCase();
    if (e.sourceId === node.id) return [{ id: e.id, name, other: titles.get(e.targetId) ?? 'removed node', out: true }];
    if (e.targetId === node.id) return [{ id: e.id, name, other: titles.get(e.sourceId) ?? 'removed node', out: false }];
    return [];
  });

  return (
    <aside aria-label="Node details"
      className="absolute inset-x-0 bottom-0 z-30 max-h-[72%] animate-slide-up overflow-y-auto rounded-t-xl bg-elevated p-4 shadow-modal md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-96 md:animate-slide-in-right md:rounded-none md:border-l md:border-border md:bg-surface md:shadow-none">
      <div className="flex items-start gap-3">
        <TypeTile type={node.type} size={28} />
        <div className="min-w-0 flex-1">
          <p className="text-caption text-fg-subtle">{label(node.type)}</p>
          <h2 className="break-words text-title-sm text-fg">{node.title}</h2>
        </div>
        <IconButton size="sm" aria-label="Close" onClick={onClose} className="pointer-coarse:h-11 pointer-coarse:w-11">
          <CloseIcon size={16} />
        </IconButton>
      </div>
      {(topic || node.importance >= 2) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-body-sm text-fg-muted">
          {topic && <Badge tone="neutral">{topic.name}</Badge>}
          <Importance value={node.importance} />
        </div>
      )}
      {node.url && (
        <a href={node.url} target="_blank" rel="noopener noreferrer"
          className="mt-3 inline-flex max-w-full items-center gap-1.5 text-body-sm text-accent-text underline-offset-2 hover:underline">
          <span className="truncate">{node.url}</span><ExternalIcon size={14} className="shrink-0" />
        </a>
      )}
      {node.summary && <p className="mt-3 max-w-[72ch] whitespace-pre-line text-body text-fg">{node.summary}</p>}
      {links.length > 0 && (
        <div className="mt-6">
          <h3 className="text-label text-fg-subtle">Links</h3>
          <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
            {links.map((l) => (
              <li key={l.id} className="flex items-center gap-2 px-3 py-2 text-body-sm">
                {l.out ? (
                  <>
                    <span className="shrink-0 text-fg-subtle">{l.name}</span>
                    <ChevronRightIcon size={14} className="shrink-0 text-fg-faint" />
                    <span className="min-w-0 truncate text-fg">{l.other}</span>
                  </>
                ) : (
                  <>
                    <span className="min-w-0 truncate text-fg">{l.other}</span>
                    <span className="shrink-0 text-fg-subtle">{l.name} this</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
