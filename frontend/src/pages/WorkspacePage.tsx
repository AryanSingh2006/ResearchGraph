import { lazy, type ReactNode, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useActions } from '../api/agents';
import { useMap, useTags } from '../api/map';
import { useWorkspace } from '../api/workspaces';
import AgentPanel from '../agents/AgentPanel';
import { StatusBadge } from '../agents/status';
import AppHeader from '../components/AppHeader';
import DemoGuide from '../components/DemoGuide';
import Presence from '../components/Presence';
import {
  AgentsIcon, ArrowLeftIcon, ChevronRightIcon, FlaskIcon, GraphIcon, HistoryIcon, ListIcon, PanelRightIcon, PlusIcon, TopicIcon,
} from '../components/icons';
import { Button, Count, ErrorText, IconButton, Skeleton, Tabs } from '../components/ui';
import ExperimentList from '../experiments/ExperimentList';
import { useMediaQuery } from '../lib/useMediaQuery';
import { plural } from '../lib/format';
import { WorkspaceContext } from '../lib/workspaceContext';
import { useLiveFeed } from '../live/useLive';
import AddNodeDialog from '../map/AddNodeDialog';
import GraphView from '../map/GraphView';
import ListView from '../map/ListView';
import NodeDrawer from '../map/NodeDrawer';
import SelectionPanel from '../map/SelectionPanel';
import SearchBox from '../map/SearchBox';
import TimelineView from '../map/TimelineView';
import TopicView from '../map/TopicView';
import UndoNotice, { useUndoShortcut } from '../map/UndoNotice';
import WorkspaceMenu from '../map/WorkspaceMenu';
import { type MobileTab, useUiStore, type View } from '../store/uiStore';
import { useUndoStore } from '../store/undoStore';

const ExperimentDrawer = lazy(() => import('../experiments/ExperimentDrawer'));

const VIEWS: { id: View; label: string; icon: ReactNode }[] = [
  { id: 'graph', label: 'Graph', icon: <GraphIcon size={14} /> },
  { id: 'topic', label: 'Topic', icon: <TopicIcon size={14} /> },
  { id: 'list', label: 'List', icon: <ListIcon size={14} /> },
  { id: 'timeline', label: 'Timeline', icon: <HistoryIcon size={14} /> },
];

export default function WorkspacePage() {
  const { workspaceId = '' } = useParams();
  const workspace = useWorkspace(workspaceId);
  const map = useMap(workspaceId);
  const tags = useTags(workspaceId);
  const actions = useActions(workspaceId);
  const live = useLiveFeed(workspaceId);
  const desktop = useMediaQuery('(min-width: 768px)');
  const wide = useMediaQuery('(min-width: 1024px)');
  const ui = useUiStore();
  const [adding, setAdding] = useState(false);

  // a fresh page per workspace; phones start on the list, which is easier to use than the canvas
  const reset = useUiStore((s) => s.reset);
  useEffect(() => {
    reset(window.matchMedia?.('(min-width: 768px)').matches ? 'graph' : 'list');
    useUndoStore.getState().clear();
  }, [workspaceId, reset]);

  const info = useMemo(() => workspace.data && {
    wid: workspaceId,
    role: workspace.data.myRole,
    canEdit: workspace.data.myRole !== 'VIEWER',
    live,
  }, [workspace.data, workspaceId, live]);
  const waiting = actions.data?.filter((a) => a.status === 'WAITING_APPROVAL').length ?? 0;
  // the replay is read-only, so nothing opens over it
  const replaying = ui.view === 'timeline';
  useUndoShortcut(!!info?.canEdit);

  if (workspace.error) {
    return (
      <div className="min-h-full">
        <AppHeader />
        <div className="mx-auto max-w-md space-y-4 p-8">
          <ErrorText error={workspace.error} />
          <Link className="inline-flex items-center gap-1.5 text-label text-accent-text hover:underline" to="/">
            <ArrowLeftIcon size={16} /> Back
          </Link>
        </div>
      </div>
    );
  }
  if (!info || !map.data) {
    return <WorkspaceSkeleton />;
  }

  const mapView = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-bg px-3">
        <Tabs variant="segmented" label="Map view" value={ui.view} onChange={ui.setView} className="max-w-full overflow-x-auto"
          items={VIEWS.map((v) => ({ id: v.id, label: v.label, icon: v.icon }))} />
        <span className="ml-auto hidden shrink-0 text-caption tabular-nums text-fg-subtle sm:inline">
          {plural(map.data.nodes.length, 'node')}<span className="mx-1.5 text-fg-faint">/</span>{plural(map.data.topics.length, 'topic')}
        </span>
      </div>
      <div className="relative min-h-0 flex-1 bg-bg">
        {ui.view === 'graph' && <GraphView map={map.data} tags={tags.data ?? []} />}
        {ui.view === 'topic' && <TopicView map={map.data} tags={tags.data ?? []} />}
        {ui.view === 'list' && <ListView map={map.data} tags={tags.data ?? []} />}
        {ui.view === 'timeline' && <TimelineView map={map.data} tags={tags.data ?? []} />}
        <Presence show={desktop && !replaying && !!ui.openNodeId} exit="slide-right">
          <NodeDrawer nodeId={ui.openNodeId!} topics={map.data.topics} />
        </Presence>
        <Presence show={desktop && !replaying && ui.selection.length > 1} exit="slide-right">
          <SelectionPanel ids={ui.selection} map={map.data} />
        </Presence>
        <UndoNotice />
      </div>
    </div>
  );

  const crumbs = (
    <>
      <span className="hidden h-5 w-px bg-border sm:block" />
      <Link to="/" className="hidden rounded px-1 text-fg-subtle transition-colors hover:text-fg sm:inline" aria-label="All workspaces">Workspaces</Link>
      <ChevronRightIcon size={14} className="hidden shrink-0 text-fg-subtle sm:block" />
      <h1 className="max-w-[34vw] truncate px-1 font-medium text-fg sm:px-0 md:max-w-[22vw] xl:max-w-xs" title={workspace.data!.name}>{workspace.data!.name}</h1>
      <StatusBadge kind="socket" status={live.state} className="ml-1"
        title={live.state === 'live' ? 'Live updates on' : live.browserOffline ? 'No network. Updates resume when you reconnect.'
          : live.state === 'connecting' ? 'Connecting to live updates' : 'Live updates are off. Reconnecting.'} />
    </>
  );

  return (
    <WorkspaceContext.Provider value={info}>
      <div className="flex h-full flex-col">
        <AppHeader
          crumbs={crumbs}
          below={!wide && <div className="px-3 pb-2.5"><SearchBox /></div>}
        >
          {wide && <SearchBox />}
          {info.canEdit && (
            desktop
              ? <Button size="sm" onClick={() => setAdding(true)}><PlusIcon size={16} />Add node</Button>
              : <IconButton variant="primary" size="sm" aria-label="Add node" onClick={() => setAdding(true)}><PlusIcon size={16} /></IconButton>
          )}
          <WorkspaceMenu workspace={workspace.data!} />
          {desktop && (
            <Button variant={ui.panelOpen ? 'subtle' : 'secondary'} size="sm" data-demo="agents-toggle" aria-pressed={ui.panelOpen}
              aria-label={ui.panelOpen ? 'Hide agents' : 'Show agents'} title={ui.panelOpen ? 'Hide agents panel' : 'Show agents panel'}
              onClick={() => ui.setPanelOpen(!ui.panelOpen)}>
              <PanelRightIcon size={16} />
              <span className="hidden lg:inline">Agents</span>
              {waiting > 0 && <Count tone="warning">{waiting}</Count>}
            </Button>
          )}
        </AppHeader>

        {desktop ? (
          <div className="flex min-h-0 flex-1">
            <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">{mapView}</main>
            <Presence show={ui.panelOpen} exit="slide-right">
              <aside aria-label="Agents" className="w-[380px] shrink-0 border-l border-border bg-surface animate-slide-in-right">
                <AgentPanel waiting={waiting} />
              </aside>
            </Presence>
          </div>
        ) : (
          <>
            <main id="main" tabIndex={-1} className="min-h-0 flex-1 bg-surface outline-none">
              <div key={ui.mobileTab} className="h-full animate-fade-in">
                {ui.mobileTab === 'map' && mapView}
                {ui.mobileTab === 'agents' && <AgentPanel waiting={waiting} />}
                {ui.mobileTab === 'experiments' && <div className="h-full overflow-y-auto"><ExperimentList /></div>}
              </div>
            </main>
            <MobileTabs tab={ui.mobileTab} onChange={ui.setMobileTab} waiting={waiting} />
            {!replaying && ui.openNodeId && <NodeDrawer nodeId={ui.openNodeId} topics={map.data.topics} />}
            {!replaying && ui.selection.length > 1 && <SelectionPanel ids={ui.selection} map={map.data} />}
          </>
        )}
        {ui.experimentId && <Suspense fallback={null}><ExperimentDrawer experimentId={ui.experimentId} /></Suspense>}
        {desktop && <DemoGuide workspaceId={workspaceId} />}
        {adding && <AddNodeDialog topics={map.data.topics} onClose={() => setAdding(false)} />}
      </div>
    </WorkspaceContext.Provider>
  );
}

function WorkspaceSkeleton() {
  return (
    <div className="flex h-full flex-col">
      <AppHeader crumbs={<Skeleton className="h-4 w-40" />} />
      <div className="flex min-h-0 flex-1">
        <div className="flex-1 p-6">
          <span className="sr-only" role="status">Loading the workspace…</span>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
          </div>
        </div>
        <div className="hidden w-[380px] space-y-3 border-l border-border bg-surface p-4 md:block">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
        </div>
      </div>
    </div>
  );
}

function MobileTabs({ tab, onChange, waiting }: { tab: MobileTab; onChange: (t: MobileTab) => void; waiting: number }) {
  const tabs: { id: MobileTab; label: string; icon: ReactNode }[] = [
    { id: 'map', label: 'Map', icon: <GraphIcon size={20} /> },
    { id: 'agents', label: 'Agents', icon: <AgentsIcon size={20} /> },
    { id: 'experiments', label: 'Experiments', icon: <FlaskIcon size={20} /> },
  ];
  return (
    <nav aria-label="Sections" className="grid grid-cols-3 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]">
      {tabs.map((t) => {
        const active = tab === t.id;
        return (
          <button key={t.id} type="button" onClick={() => onChange(t.id)} aria-current={active ? 'page' : undefined}
            className={`relative flex h-14 flex-col items-center justify-center gap-1 text-micro transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${active ? 'text-fg' : 'text-fg-subtle'}`}>
            {active && <span className="absolute inset-x-8 top-0 h-0.5 rounded-full bg-accent" />}
            <span className="relative">
              {t.icon}
              {t.id === 'agents' && waiting > 0 && (
                <span className="absolute -right-2.5 -top-1.5"><Count tone="warning">{waiting}</Count></span>
              )}
            </span>
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
