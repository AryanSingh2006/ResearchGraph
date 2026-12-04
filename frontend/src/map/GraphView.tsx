import {
  Background, BackgroundVariant, type Connection, ConnectionMode, EdgeChangeset, type EdgeMouseHandler, MarkerType, MiniMap,
  type NodeChange, NodeChangeset, type NodeMouseHandler, type OnNodeDrag, type OnSelectionChangeFunc, ReactFlow, ReactFlowProvider, SelectionMode,
  useEdgesState, useNodesState, useReactFlow, useViewportStore, type ViewportStore, type XYPosition,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type NodeMove, useCreateEdge, useDecideEdge, useDeleteMany, useMoveNodes } from '../api/map';
import type { Edge, MapSnapshot, Tag } from '../api/types';
import { CloseIcon, FitViewIcon, GraphIcon, HandIcon, MinusIcon, PlusIcon, PointerIcon, UndoIcon } from '../components/icons';
import { EmptyState, Kbd } from '../components/ui';
import { NODE_COLORS, label, modKey, topicColour } from '../lib/format';
import {
  frameBoxes, NODE_HEIGHT, NODE_WIDTH, overlapping, placeNodes, topicAt, topicsAfterDrop,
} from '../lib/layout';
import { EXIT_BASE, motionAllowed, useArrivals } from '../lib/motion';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useThemeStore } from '../store/themeStore';
import { toast } from '../store/toastStore';
import { useUiStore } from '../store/uiStore';
import { useUndoStore } from '../store/undoStore';
import { LinkEdge, type LinkFlowEdge } from './edges';
import { ResearchNode, type ResearchFlowNode, TopicGroupNode, type TopicFlowNode } from './nodes';
import { useZoomLevel } from './zoom';

const nodeTypes = { research: ResearchNode, topic: TopicGroupNode };
const edgeTypes = { link: LinkEdge };
const TOPIC_PREFIX = 'topic-';

type FlowNode = ResearchFlowNode | TopicFlowNode;
export type Tool = 'select' | 'hand';

interface Props {
  map: MapSnapshot;
  tags: Tag[];
  /** Only these nodes are shown (topic view); all when missing. */
  visible?: Set<string>;
  /** Nodes drawn with a highlight ring (timeline replay). */
  highlight?: Set<string>;
  /** Fit the view again whenever nodes come or go, so new ones stay on screen (timeline replay). */
  follow?: boolean;
  /** The help line at the bottom; off where it would cover other controls. */
  hint?: boolean;
}

const touchScreen = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/** Shortcuts act only when the board (or nothing) has focus, not while typing or using a drawer or dialog. */
// Element, not HTMLElement: a clicked link keeps the focus on its SVG group, and keys pressed then must still count
const onBoard = (target: EventTarget | null) =>
  target === document.body
  || (target instanceof Element && !!target.closest('.react-flow, [aria-label="Canvas tools"]')
    && !target.closest('input, textarea, select, [contenteditable="true"]'));

function Canvas({ map, tags, visible, highlight, follow = false, hint = true }: Props) {
  const { wid, canEdit } = useWorkspaceInfo();
  const selection = useUiStore((s) => s.selection);
  const setSelection = useUiStore((s) => s.setSelection);
  const toggleEdge = useUiStore((s) => s.toggleEdge);
  const centerOn = useUiStore((s) => s.centerOn);
  const moveNodes = useMoveNodes(wid);
  const decide = useDecideEdge(wid);
  const connect = useCreateEdge(wid);
  const deleteMany = useDeleteMany(wid);
  const flow = useReactFlow<FlowNode, LinkFlowEdge>();
  const desktop = useMediaQuery('(min-width: 768px)');
  const wide = useMediaQuery('(min-width: 1024px)');
  const theme = useThemeStore((s) => s.theme);
  // on a phone a finger drag should move the board; with a mouse it draws a selection box
  const [tool, setTool] = useState<Tool>(() => (touchScreen() ? 'hand' : 'select'));
  const [dragging, setDragging] = useState<Set<string>>(new Set());

  const shownNodes = useMemo(
    () => (visible ? map.nodes.filter((n) => visible.has(n.id)) : map.nodes),
    [map.nodes, visible],
  );
  const positions = useMemo(() => placeNodes(shownNodes, map.topics), [shownNodes, map.topics]);
  const laidOut = useMemo(() => overlapping(shownNodes), [shownNodes]);
  const tagById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  // nodes an agent or a teammate adds while the board is open scale in; the replay has its own highlight
  const arrived = useArrivals(visible ? undefined : shownNodes.map((n) => n.id));

  const buildNodes = useCallback((): ResearchFlowNode[] => {
    const selected = new Set(useUiStore.getState().selection);
    return shownNodes.map((n) => ({
      id: n.id,
      type: 'research',
      ariaLabel: nodeName(n.type, n.title),
      position: positions.get(n.id) ?? { x: n.posX, y: n.posY },
      data: { node: n, tags: n.tagIds.map((id) => tagById.get(id)).filter((t): t is Tag => !!t) },
      draggable: canEdit,
      selected: selected.has(n.id),
      ...(highlight?.has(n.id) ? { className: 'rg-new' } : arrived.has(n.id) ? { className: 'rg-node-in' } : {}),
    }));
  }, [shownNodes, positions, tagById, canEdit, highlight, arrived]);

  const [nodes, setNodes, onNodesChange] = useNodesState<ResearchFlowNode>(buildNodes());
  const current = useRef(nodes);
  current.current = nodes;
  // removed nodes stay a moment as inert copies that fade out, so a deletion reads as one, not as a jump
  const [ghosts, setGhosts] = useState<ResearchFlowNode[]>([]);
  const ghostTimers = useRef<number[]>([]);
  useEffect(() => {
    const next = buildNodes();
    const keep = new Set(next.map((n) => n.id));
    const gone = visible || !motionAllowed() ? [] : current.current.filter((n) => !keep.has(n.id)).slice(0, 40);
    setGhosts((g) => [
      ...g.filter((n) => !keep.has(n.id)),
      ...gone.map((n) => ({
        ...n, className: 'rg-node-out', selected: false, draggable: false, selectable: false, connectable: false, focusable: false,
      })),
    ]);
    setNodes(next);
    if (!gone.length) return;
    const ids = new Set(gone.map((n) => n.id));
    // not cleared when the effect reruns: a refetch right after a delete must not leave ghosts behind
    ghostTimers.current.push(window.setTimeout(() => setGhosts((g) => g.filter((n) => !ids.has(n.id))), EXIT_BASE + 20));
  }, [buildNodes, setNodes, visible]);
  useEffect(() => () => ghostTimers.current.forEach((t) => window.clearTimeout(t)), []);

  // selection made outside the canvas (list view, search, the selection panel) shows on the canvas too
  useEffect(() => {
    const wanted = new Set(selection);
    setNodes((prev) => (prev.some((n) => !!n.selected !== wanted.has(n.id))
      ? prev.map((n) => ({ ...n, selected: wanted.has(n.id) }))
      : prev));
  }, [selection, setNodes]);

  const onSelectionChange: OnSelectionChangeFunc<FlowNode, LinkFlowEdge> = useCallback(({ nodes: picked }) => {
    setSelection(picked.filter((n) => n.type === 'research').map((n) => n.id));
  }, [setSelection]);

  // live positions, so topic frames follow the nodes while they are dragged
  const live = useMemo(() => new Map<string, XYPosition>(nodes.map((n) => [n.id, n.position])), [nodes]);
  const frames = useMemo(() => frameBoxes(shownNodes, live, dragging, positions), [shownNodes, live, dragging, positions]);

  const dropTarget = useMemo(() => {
    const first = nodes.find((n) => dragging.has(n.id));
    if (!first) return null;
    const target = topicAt(frames, { x: first.position.x + NODE_WIDTH / 2, y: first.position.y + NODE_HEIGHT / 2 });
    return target !== first.data.node.topicId ? target : null;
  }, [nodes, dragging, frames]);

  // dragged nodes that would leave their topic if dropped now, and the topics they would leave
  const leaving = useMemo(() => {
    const ids = new Set<string>();
    const topics = new Set<string>();
    for (const n of nodes) {
      const topicId = n.data.node.topicId;
      if (!dragging.has(n.id) || !topicId) continue;
      const at = topicAt(frames, { x: n.position.x + NODE_WIDTH / 2, y: n.position.y + NODE_HEIGHT / 2 });
      if (at !== topicId) {
        ids.add(n.id);
        topics.add(topicId);
      }
    }
    return { ids, topics };
  }, [nodes, dragging, frames]);

  const memberCount = useMemo(() => {
    const counts = new Map<string, number>();
    shownNodes.forEach((n) => n.topicId && counts.set(n.topicId, (counts.get(n.topicId) ?? 0) + 1));
    return counts;
  }, [shownNodes]);

  const topicNodes: TopicFlowNode[] = useMemo(() => map.topics.filter((t) => frames.has(t.id)).map((t) => {
    const box = frames.get(t.id)!;
    return {
      id: `${TOPIC_PREFIX}${t.id}`,
      type: 'topic',
      position: { x: box.x, y: box.y },
      width: box.width,
      height: box.height,
      data: {
        name: t.name, color: topicColour(t.color), count: memberCount.get(t.id) ?? 0, width: box.width, height: box.height,
        dropTarget: t.id === dropTarget, leaving: leaving.topics.has(t.id), canEdit,
      },
      draggable: canEdit,
      dragHandle: '.topic-handle',
      selectable: false,
      connectable: false,
      zIndex: -1,
    };
  }), [map.topics, frames, dropTarget, leaving, canEdit, memberCount]);

  const allNodes = useMemo<FlowNode[]>(() => [
    ...topicNodes,
    ...ghosts,
    ...(leaving.ids.size ? nodes.map((n) => (leaving.ids.has(n.id) ? { ...n, className: 'rg-leaving' } : n)) : nodes),
  ], [topicNodes, ghosts, nodes, leaving]);

  // the mutation objects are new on every render, their mutate functions are not; depending on the objects made the
  // edges rebuild after every render, which rendered again, in a loop that kept the page busy without a pause
  const decideEdge = decide.mutate;
  const deleteItems = deleteMany.mutate;
  const moveMany = moveNodes.mutate;
  const createEdge = connect.mutate;
  const buildEdges = useCallback((): LinkFlowEdge[] => {
    const shown = new Set(shownNodes.map((n) => n.id));
    const titles = new Map(shownNodes.map((n) => [n.id, n.title]));
    return map.edges
      .filter((e) => e.status !== 'REJECTED' && shown.has(e.sourceId) && shown.has(e.targetId))
      .map((e) => ({
        id: e.id,
        source: e.sourceId,
        target: e.targetId,
        type: 'link',
        ariaLabel: edgeName(e, titles),
        markerEnd: { type: MarkerType.ArrowClosed, color: e.status === 'SUGGESTED' ? 'var(--rg-warning)' : 'var(--rg-edge)' },
        data: {
          edge: e, canEdit,
          onDecide: (id, accept) => decideEdge({ id, accept }),
          onSelect: (id, additive) => selectEdgeRef.current(id, additive),
          onDelete: (id) => deleteItems({ nodeIds: [], edgeIds: [id] }, { onError: (e) => toast.error('Could not delete the link', e) }),
        },
      }));
  }, [map.edges, shownNodes, canEdit, decideEdge, deleteItems]);

  const [edges, setEdges, onEdgesChange] = useEdgesState<LinkFlowEdge>(buildEdges());
  const selectEdge = useCallback((id: string, additive: boolean) => {
    setEdges((prev) => prev.map((x) => {
      if (x.id === id) return { ...x, selected: additive ? !x.selected : true };
      return additive || !x.selected ? x : { ...x, selected: false };
    }));
    if (!additive) setSelection([]);
  }, [setEdges, setSelection]);
  // the edge data is built before setEdges exists, so it reaches selectEdge through a ref
  const selectEdgeRef = useRef(selectEdge);
  useEffect(() => { selectEdgeRef.current = selectEdge; }, [selectEdge]);
  useEffect(() => {
    setEdges((prev) => {
      const selected = new Set(prev.filter((e) => e.selected).map((e) => e.id));
      return buildEdges().map((e) => ({ ...e, selected: selected.has(e.id) }));
    });
  }, [buildEdges, setEdges]);

  /** Moves every node of a topic by the distance its frame was dragged. */
  const moveTopic = useCallback((topicId: string, to: XYPosition) => {
    const box = frames.get(topicId);
    if (!box) return;
    const dx = to.x - box.x;
    const dy = to.y - box.y;
    if (dx === 0 && dy === 0) return;
    const members = new Set(shownNodes.filter((n) => n.topicId === topicId).map((n) => n.id));
    setNodes((prev) => prev.map((n) => (members.has(n.id)
      ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }
      : n)));
  }, [frames, shownNodes, setNodes]);

  // Ctrl / Cmd / Shift + click on a node is handled here and not by React Flow, which only sees the modifier when it
  // caught the key press itself; for that click its own select / unselect changes are ignored
  const modifierClick = useRef(false);
  const onPointerDownCapture = useCallback((e: PointerEvent) => {
    modifierClick.current = (e.ctrlKey || e.metaKey || e.shiftKey)
      && e.target instanceof Element && !!e.target.closest('.react-flow__node-research, .react-flow__edge');
  }, []);
  const onEdgeClick: EdgeMouseHandler<LinkFlowEdge> = useCallback((e, edge) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) selectEdge(edge.id, true);
  }, [selectEdge]);
  const onNodeClick: NodeMouseHandler<FlowNode> = useCallback((e, node) => {
    if (node.type !== 'research') return;
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      const current = useUiStore.getState().selection;
      setSelection(current.includes(node.id) ? current.filter((id) => id !== node.id) : [...current, node.id]);
    } else if (touchScreen()) {
      // a double tap is awkward on a phone, so there one tap opens the node, and the next tap closes it
      useUiStore.getState().toggleOpen(node.id);
    }
  }, [setSelection]);

  // a click (or the click that starts a drag) only selects; a double-click opens the details and a second one on
  // the same node closes them, so the drawer does not pop up over the board while nodes are being arranged
  const onNodeDoubleClick: NodeMouseHandler<FlowNode> = useCallback((_e, node) => {
    if (node.type === 'research') useUiStore.getState().toggleOpen(node.id);
  }, []);

  const handleNodesChange = useCallback((changes: NodeChangeset<FlowNode>) => {
    const own: NodeChange<ResearchFlowNode>[] = [];
    for (const c of changes.toArray()) {
      if ('id' in c && c.id.startsWith(TOPIC_PREFIX)) {
        if (c.type === 'position' && c.position) moveTopic(c.id.slice(TOPIC_PREFIX.length), c.position);
      } else if (c.type === 'select' && modifierClick.current) {
        continue;
      } else if (c.type !== 'remove') {
        // deleting goes through the API (Delete key below), never only on screen
        own.push(c as NodeChange<ResearchFlowNode>);
      }
    }
    if (own.length) onNodesChange(new NodeChangeset<ResearchFlowNode>(own));
  }, [moveTopic, onNodesChange]);

  const handleEdgesChange = useCallback((changes: EdgeChangeset<LinkFlowEdge>) => {
    const kept = changes.toArray().filter((c) => c.type !== 'remove' && !(c.type === 'select' && modifierClick.current));
    if (kept.length) onEdgesChange(new EdgeChangeset<LinkFlowEdge>(kept));
  }, [onEdgesChange]);

  // the first drag after an automatic layout also saves where the other laid-out nodes were put
  const savedLayout = useRef(false);
  const save = useCallback((moved: { id: string; position: XYPosition }[], topics = new Map<string, string | null>()) => {
    const moves = new Map<string, NodeMove>(moved.map((n) => [n.id, {
      id: n.id, x: Math.round(n.position.x), y: Math.round(n.position.y),
      ...(topics.has(n.id) ? { topicId: topics.get(n.id) } : {}),
    }]));
    if (!savedLayout.current && laidOut.size > 0) {
      savedLayout.current = true;
      laidOut.forEach((id) => {
        const p = live.get(id);
        if (!moves.has(id) && p) moves.set(id, { id, x: Math.round(p.x), y: Math.round(p.y) });
      });
    }
    moveMany([...moves.values()], { onError: (e) => toast.error('Could not move the nodes', e) });
  }, [laidOut, live, moveMany]);

  const onNodeDragStart: OnNodeDrag<FlowNode> = useCallback((_e, _node, dragged) => {
    setDragging(new Set(dragged.filter((n) => n.type === 'research').map((n) => n.id)));
  }, []);

  const onNodeDragStop: OnNodeDrag<FlowNode> = useCallback((_e, node, dragged) => {
    setDragging(new Set());
    if (node.type === 'topic') {
      const topicId = node.id.slice(TOPIC_PREFIX.length);
      save(nodes.filter((n) => n.data.node.topicId === topicId));
      return;
    }
    const moved = dragged.filter((n) => n.type === 'research');
    const at = new Map(live);
    moved.forEach((n) => at.set(n.id, n.position));
    save(moved, topicsAfterDrop(shownNodes, at, new Set(moved.map((n) => n.id)), positions));
  }, [nodes, live, shownNodes, positions, save]);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    const exists = map.edges.some((e) => e.status !== 'REJECTED'
      && ((e.sourceId === c.source && e.targetId === c.target) || (e.sourceId === c.target && e.targetId === c.source)));
    if (!exists) createEdge({ sourceId: c.source, targetId: c.target, type: 'RELATED' }, { onError: (e) => toast.error('Could not link the nodes', e) });
  }, [createEdge, map.edges]);

  const deleteSelected = useCallback(() => {
    const nodeIds = useUiStore.getState().selection;
    const edgeIds = edges.filter((e) => e.selected).map((e) => e.id);
    if (!canEdit || (nodeIds.length === 0 && edgeIds.length === 0)) return;
    if (nodeIds.length) setSelection([]);
    deleteItems({ nodeIds, edgeIds }, { onError: (e) => toast.error('Could not delete', e) });
  }, [canEdit, edges, deleteItems, setSelection]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!onBoard(e.target) || e.altKey) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'a') {
          e.preventDefault();
          setSelection(shownNodes.map((n) => n.id));
        }
        return;
      }
      switch (e.key) {
        case 'v': case 'V': case '1': setTool('select'); break;
        case 'h': case 'H': case '2': setTool('hand'); break;
        case 'Delete': case 'Backspace': deleteSelected(); break;
        case 'Enter': {
          // a focused node opens and closes its details from the keyboard, like a double-click
          const focused = e.target instanceof Element ? e.target.closest('.react-flow__node-research') : null;
          const id = focused?.getAttribute('data-id');
          if (id) useUiStore.getState().toggleOpen(id);
          break;
        }
        case 'Escape':
          setSelection([]);
          toggleEdge(null);
          setEdges((prev) => prev.map((x) => (x.selected ? { ...x, selected: false } : x)));
          break;
        default:
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shownNodes, setSelection, deleteSelected, toggleEdge, setEdges]);

  // a hovered node (after a short pause, so sweeping the mouse over the board does not flicker) or the one selected
  // node keeps its links and neighbours at full strength and dims the rest
  const [hovered, setHovered] = useState<string | null>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const onNodeMouseEnter: NodeMouseHandler<FlowNode> = useCallback((_e, node) => {
    window.clearTimeout(hoverTimer.current);
    if (node.type !== 'research') return;
    hoverTimer.current = window.setTimeout(() => setHovered(node.id), 220);
  }, []);
  const onNodeMouseLeave = useCallback(() => {
    window.clearTimeout(hoverTimer.current);
    setHovered(null);
  }, []);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  // while the board pans or zooms, cards slide under a still mouse; without this every one of them would light up
  // its neighbourhood in turn. The class is set on the element directly, so moving costs no React render.
  const board = useRef<HTMLDivElement>(null);
  const onMoveStart = useCallback(() => {
    window.clearTimeout(hoverTimer.current);
    setHovered(null);
    board.current?.classList.add('rg-moving');
  }, []);
  const onMoveEnd = useCallback(() => board.current?.classList.remove('rg-moving'), []);

  const neighbours = useMemo(() => {
    const byNode = new Map<string, { nodes: string[]; edges: string[] }>();
    const add = (at: string, other: string, edge: string) => {
      const entry = byNode.get(at) ?? { nodes: [], edges: [] };
      entry.nodes.push(other);
      entry.edges.push(edge);
      byNode.set(at, entry);
    };
    edges.forEach((e) => {
      add(e.source, e.target, e.id);
      add(e.target, e.source, e.id);
    });
    return byNode;
  }, [edges]);

  const focus = dragging.size > 0 ? null : hovered ?? (selection.length === 1 ? selection[0]! : null);
  const focusCss = useMemo(() => (focus ? focusRules(focus, neighbours.get(focus)) : ''), [focus, neighbours]);

  useEffect(() => {
    if (!centerOn) return;
    const p = positions.get(centerOn.nodeId);
    if (p) void flow.setCenter(p.x + NODE_WIDTH / 2, p.y + NODE_HEIGHT / 2, { zoom: 1.1, duration: 400 });
  }, [centerOn, positions, flow]);

  const shownCount = shownNodes.length;
  useEffect(() => {
    if (!follow) return;
    // after React Flow has measured the new nodes
    const frame = requestAnimationFrame(() => void flow.fitView({ duration: 300, maxZoom: 1.1 }));
    return () => cancelAnimationFrame(frame);
  }, [follow, shownCount, flow]);

  const level = useZoomLevel();

  return (
    <div ref={board} className="@container absolute inset-0" onPointerDownCapture={onPointerDownCapture}>
      {focusCss && <style>{focusCss}</style>}
      <ReactFlow<FlowNode, LinkFlowEdge>
        className={`rg-tool-${tool} rg-level-${level}${focus ? ' rg-focusing' : ''}${edges.length > DENSE_EDGES ? ' rg-dense' : ''}`}
        nodes={allNodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onSelectionChange={onSelectionChange}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        onNodeMouseEnter={onNodeMouseEnter}
        onNodeMouseLeave={onNodeMouseLeave}
        onMoveStart={onMoveStart}
        onMoveEnd={onMoveEnd}
        onEdgeClick={onEdgeClick}
        zoomOnDoubleClick={false}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onNodeDragStop}
        onPaneClick={() => toggleEdge(null)}
        onConnect={canEdit ? onConnect : undefined}
        nodesConnectable={canEdit}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={28}
        connectionLineStyle={{ stroke: 'var(--rg-accent)', strokeWidth: 1.5, strokeDasharray: '6 4' }}
        // select tool: dragging on the board draws a selection box, the middle or right button moves the board;
        // hand tool (and Space held down): dragging moves the board
        selectionOnDrag={tool === 'select'}
        panOnDrag={tool === 'hand' ? true : [1, 2]}
        selectionMode={SelectionMode.Partial}
        multiSelectionKeyCode={null}
        // the wheel scrolls the board, Ctrl + wheel or a pinch zooms
        panOnScroll
        deleteKeyCode={null}
        forceColorMode={theme}
        fitView
        fitViewOptions={desktop ? FIT : PHONE_FIT}
        minZoom={0.1}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
        // with 100+ nodes, cards and links off screen are left out of the DOM; panning and zooming stay smooth
        onlyRenderVisibleElements={allNodes.length > VISIBLE_ONLY_FROM}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} className="rg-grid" />
        <ZoomControls fit={desktop ? FIT : PHONE_FIT} />
        {wide && (
          <MiniMap pannable zoomable ariaLabel="Overview of the map" className="rg-minimap"
            style={{ width: 200, height: 136 }} offsetScale={8} nodeBorderRadius={12} nodeStrokeWidth={0}
            nodeClassName={(n) => (n.type === 'topic' ? 'rg-mini-topic' : '')}
            nodeColor={(n) => (n.type === 'topic'
              ? 'transparent'
              : `color-mix(in srgb, ${NODE_COLORS[(n as ResearchFlowNode).data.node.type] ?? NODE_COLORS.PAGE} 80%, transparent)`)} />
        )}
      </ReactFlow>
      <CanvasToolbar tool={tool} onTool={setTool} />
      {hint && desktop && <HintBar canEdit={canEdit} />}
    </div>
  );
}

// pixels in React Flow 13: clear of the toolbar on top and the zoom controls below
// past this many links the labels on the whole board overlap; then only the links in focus show theirs
const DENSE_EDGES = 60;
const VISIBLE_ONLY_FROM = 60;

/** "Paper: Dropout", but not "Result: Result: run 1" when the title already starts with the type. */
export function nodeName(type: string, title: string): string {
  const kind = label(type);
  return title.toLowerCase().startsWith(`${kind.toLowerCase()}:`) ? title : `${kind}: ${title}`;
}

/** A link read out as a sentence ("Paper A produced Result B"), not as two ids. */
export function edgeName(e: Edge, titles: Map<string, string>): string {
  const relation = e.label || e.type.toLowerCase().replace(/_/g, ' ');
  const name = `${titles.get(e.sourceId) ?? 'A node'} ${relation} ${titles.get(e.targetId) ?? 'a node'}`;
  return e.status === 'SUGGESTED' ? `${name} (suggested)` : name;
}

const FIT = { padding: { top: 76, bottom: 76, left: 40, right: 40 }, maxZoom: 1 };
// a phone is too narrow to fit a whole row of cards; below this zoom the titles cannot be read, so the fit stops here
// and the rest of the map is a swipe away
const PHONE_FIT = { ...FIT, padding: { top: 76, bottom: 76, left: 16, right: 16 }, minZoom: 0.75 };

/** CSS that lifts one node, its neighbours and the links between them out of the dimmed board. */
export function focusRules(id: string, around: { nodes: string[]; edges: string[] } | undefined): string {
  const nodes = [id, ...(around?.nodes ?? [])].map((n) => `.rg-focusing .react-flow__node[data-id="${n}"]`);
  const edges = around?.edges ?? [];
  const lines = edges.map((e) => `.rg-focusing .react-flow__edge[data-id="${e}"]`);
  const labels = edges.map((e) => `.react-flow.rg-focusing .rg-edge-label[data-edge-label="${e}"]`);
  let css = `${nodes.join(',')}{opacity:1}`;
  if (lines.length) {
    css += `${[...lines, ...labels].join(',')}{opacity:1;visibility:visible}`;
    css += `${lines.map((l) => `${l} .react-flow__edge-path`).join(',')}{stroke:var(--rg-accent)!important;stroke-width:2px!important}`;
  }
  return css;
}

const HINT_KEY = 'rg.mapHintDismissed';

/** First-visit help line with the main gestures; once closed it stays closed. */
function HintBar({ canEdit }: { canEdit: boolean }) {
  const [shown, setShown] = useState(() => {
    try {
      return localStorage.getItem(HINT_KEY) !== '1';
    } catch {
      return true;
    }
  });
  if (!shown) return null;
  const close = () => {
    setShown(false);
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      // private mode: it only stays closed for this visit
    }
  };
  return (
    <div role="note" className="absolute bottom-4 left-[200px] z-10 hidden items-center gap-3 rounded-xl bg-elevated py-1.5 pl-3 pr-1.5 text-caption text-fg-subtle shadow-float animate-fade-in @min-[1100px]:flex">
      <span className="flex items-center gap-1.5 whitespace-nowrap"><Kbd>Double-click</Kbd> open</span>
      {canEdit && <span className="flex items-center gap-1.5 whitespace-nowrap"><Kbd>Drag a dot</Kbd> link</span>}
      <span className="flex items-center gap-1.5 whitespace-nowrap"><Kbd>Space</Kbd> + drag to move</span>
      <span className="flex items-center gap-1.5 whitespace-nowrap"><Kbd>{modKey()}</Kbd> + scroll to zoom</span>
      {canEdit && <span className="flex items-center gap-1.5 whitespace-nowrap"><Kbd>{modKey()} Z</Kbd> undo</span>}
      <button type="button" aria-label="Hide these tips" title="Hide these tips" onClick={close}
        className="flex h-6 w-6 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg">
        <CloseIcon size={14} />
      </button>
    </div>
  );
}

const zoomSelector = (s: ViewportStore) => Math.round(s.transform[2] * 100);

const ctrl = 'flex h-8 w-8 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-45 disabled:hover:bg-transparent pointer-coarse:h-11 pointer-coarse:w-11';

/** Zoom out, the zoom level (click for 100%), zoom in and fit, bottom-left on the board. */
function ZoomControls({ fit }: { fit: typeof FIT }) {
  const flow = useReactFlow();
  const zoom = useViewportStore(zoomSelector);
  return (
    <div role="group" aria-label="Zoom" className="absolute bottom-4 left-4 z-10 flex items-center gap-0.5 rounded-xl bg-elevated p-1 shadow-float">
      <button type="button" aria-label="Zoom out" title={`Zoom out (${modKey()} + scroll)`} className={ctrl} disabled={zoom <= 10}
        onClick={() => void flow.zoomOut({ duration: 160 })}><MinusIcon size={16} /></button>
      <button type="button" aria-label={`Zoom ${zoom}%, reset to 100%`} title="Reset to 100%"
        className="h-8 min-w-12 rounded-md px-1 font-mono text-mono-sm tabular-nums text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg pointer-coarse:h-11"
        onClick={() => void flow.zoomTo(1, { duration: 200 })}>{zoom}%</button>
      <button type="button" aria-label="Zoom in" title={`Zoom in (${modKey()} + scroll)`} className={ctrl} disabled={zoom >= 200}
        onClick={() => void flow.zoomIn({ duration: 160 })}><PlusIcon size={16} /></button>
      <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border" />
      <button type="button" aria-label="Fit the map" title="Fit the map" className={ctrl}
        onClick={() => void flow.fitView({ ...fit, duration: 300 })}><FitViewIcon size={16} /></button>
    </div>
  );
}

const TOOLS: { id: Tool; label: string; key: string; icon: typeof PointerIcon }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: PointerIcon },
  { id: 'hand', label: 'Move the board', key: 'H', icon: HandIcon },
];

const toolButton = 'flex h-8 w-8 items-center justify-center rounded-md transition-colors pointer-coarse:h-11 pointer-coarse:w-11';

export function CanvasToolbar({ tool, onTool }: { tool: Tool; onTool: (tool: Tool) => void }) {
  const { canEdit } = useWorkspaceInfo();
  const canUndo = useUndoStore((s) => s.past.length > 0);
  const next = useUndoStore((s) => s.past[s.past.length - 1]?.label);
  const canRedo = useUndoStore((s) => s.future.length > 0);
  const again = useUndoStore((s) => s.future[s.future.length - 1]?.label);
  return (
    <div role="toolbar" aria-label="Canvas tools"
      className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-xl bg-elevated p-1 shadow-float">
      {TOOLS.map((t) => (
        <button key={t.id} type="button" aria-label={t.label} aria-pressed={tool === t.id} title={`${t.label} (${t.key})`}
          aria-keyshortcuts={t.key}
          onClick={() => onTool(t.id)}
          className={`${toolButton} ${tool === t.id ? 'bg-accent-soft text-accent-text' : 'text-fg-subtle hover:bg-surface-2 hover:text-fg'}`}>
          <t.icon size={16} />
        </button>
      ))}
      {canEdit && (
        <>
          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border" />
          <button type="button" aria-label="Undo" title={next ? `Undo ${next} (${modKey()} + Z)` : 'Nothing to undo'} disabled={!canUndo}
            onClick={() => void useUndoStore.getState().undo()}
            className={`${toolButton} text-fg-subtle hover:bg-surface-2 hover:text-fg disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-fg-subtle`}>
            <UndoIcon size={16} />
          </button>
          <button type="button" aria-label="Redo" title={again ? `Redo ${again} (${modKey()} + Shift + Z)` : 'Nothing to redo'} disabled={!canRedo}
            onClick={() => void useUndoStore.getState().redo()}
            className={`${toolButton} text-fg-subtle hover:bg-surface-2 hover:text-fg disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-fg-subtle`}>
            <UndoIcon size={16} className="-scale-x-100" />
          </button>
        </>
      )}
    </div>
  );
}

export default function GraphView(props: Props) {
  if (props.map.nodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <EmptyState icon={<GraphIcon size={20} />} title="The map is empty">
          Add a node, or load the Dropout sample from the menu.
        </EmptyState>
      </div>
    );
  }
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}
