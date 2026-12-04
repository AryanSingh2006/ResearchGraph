import { create } from 'zustand';

export type View = 'graph' | 'topic' | 'list' | 'timeline';
export type MobileTab = 'map' | 'agents' | 'experiments';
export type PanelTab = 'feed' | 'approvals' | 'agents' | 'experiments';

interface UiState {
  view: View;
  focusTopicId: string | null;
  tagFilter: string | null;
  /** The one selected node, or null when none or several are selected. */
  selectedNodeId: string | null;
  /**
   * The node shown in the drawer. Selecting a node on the canvas (a click, or the click that starts a drag) does not
   * open it, so the drawer never covers the board while you arrange it; a double-click does.
   */
  openNodeId: string | null;
  /** Every selected node; several open the selection panel instead of the drawer. */
  selection: string[];
  /** The link whose reason is unfolded; only one at a time. */
  openEdgeId: string | null;
  experimentId: string | null;
  panelTab: PanelTab;
  panelOpen: boolean;
  mobileTab: MobileTab;
  /** Bumped to ask the canvas to centre on a node (search results); the counter makes repeats work. */
  centerOn: { nodeId: string; n: number } | null;
  setView: (view: View) => void;
  focusTopic: (topicId: string | null) => void;
  setTagFilter: (tagId: string | null) => void;
  /** Selects one node and opens it in the drawer (list view, search, selection panel); null clears both. */
  selectNode: (nodeId: string | null) => void;
  /** Opens a node in the drawer and makes it the selection; null only closes the drawer. */
  openNode: (nodeId: string | null) => void;
  /** Double-click: opens the node, or closes the drawer when that node is already open. */
  toggleOpen: (nodeId: string) => void;
  setSelection: (nodeIds: string[]) => void;
  /** Ctrl / Cmd / Shift click: add the node to the selection or take it out. */
  toggleSelected: (nodeId: string) => void;
  toggleEdge: (edgeId: string | null) => void;
  openExperiment: (experimentId: string | null) => void;
  setPanelTab: (tab: PanelTab) => void;
  setPanelOpen: (open: boolean) => void;
  setMobileTab: (tab: MobileTab) => void;
  jumpToNode: (nodeId: string) => void;
  reset: (view: View) => void;
}

const selected = (selection: string[]) => ({ selection, selectedNodeId: selection.length === 1 ? selection[0] : null });

/** A new selection keeps the drawer only while it is still exactly the open node. */
const keepOpen = (openNodeId: string | null, selection: string[]) =>
  (openNodeId && selection.length === 1 && selection[0] === openNodeId ? openNodeId : null);

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

export const useUiStore = create<UiState>((set) => ({
  view: 'graph',
  focusTopicId: null,
  tagFilter: null,
  selectedNodeId: null,
  openNodeId: null,
  selection: [],
  openEdgeId: null,
  experimentId: null,
  panelTab: 'feed',
  panelOpen: true,
  mobileTab: 'map',
  centerOn: null,
  setView: (view) => set({ view }),
  focusTopic: (focusTopicId) => set({ focusTopicId, view: 'topic', mobileTab: 'map' }),
  setTagFilter: (tagFilter) => set({ tagFilter, view: 'list', mobileTab: 'map' }),
  selectNode: (nodeId) => set({ ...selected(nodeId ? [nodeId] : []), openNodeId: nodeId }),
  openNode: (nodeId) => set(nodeId ? { ...selected([nodeId]), openNodeId: nodeId } : { openNodeId: null }),
  toggleOpen: (nodeId) => set((s) => (s.openNodeId === nodeId
    ? { openNodeId: null }
    : { ...selected([nodeId]), openNodeId: nodeId })),
  // the canvas reports its selection on every change; skipping equal lists keeps it from re-rendering in a loop
  setSelection: (nodeIds) => set((s) => (sameIds(s.selection, nodeIds)
    ? s
    : { ...selected(nodeIds), openNodeId: keepOpen(s.openNodeId, nodeIds) })),
  toggleSelected: (nodeId) => set((s) => {
    const next = s.selection.includes(nodeId) ? s.selection.filter((id) => id !== nodeId) : [...s.selection, nodeId];
    return { ...selected(next), openNodeId: keepOpen(s.openNodeId, next) };
  }),
  toggleEdge: (edgeId) => set((s) => ({ openEdgeId: edgeId && s.openEdgeId !== edgeId ? edgeId : null })),
  openExperiment: (experimentId) => set({ experimentId }),
  setPanelTab: (panelTab) => set({ panelTab, panelOpen: true }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setMobileTab: (mobileTab) => set({ mobileTab }),
  jumpToNode: (nodeId) =>
    set((s) => ({
      ...selected([nodeId]),
      openNodeId: nodeId,
      mobileTab: 'map',
      view: s.view === 'list' ? 'list' : 'graph',
      centerOn: { nodeId, n: (s.centerOn?.n ?? 0) + 1 },
    })),
  reset: (view) => set({
    view, focusTopicId: null, tagFilter: null, selectedNodeId: null, openNodeId: null, selection: [], openEdgeId: null, experimentId: null, centerOn: null, mobileTab: 'map',
  }),
}));
