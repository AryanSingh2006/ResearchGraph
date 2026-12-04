import {
  Background, BackgroundVariant, type Connection, ConnectionMode, Controls, EdgeChangeset, type EdgeMouseHandler, MarkerType, MiniMap,
  type NodeChange, NodeChangeset, type NodeMouseHandler, type OnNodeDrag, type OnSelectionChangeFunc, ReactFlow, ReactFlowProvider, SelectionMode,
  useEdgesState, useNodesState, useReactFlow, type XYPosition,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type NodeMove, useCreateEdge, useDecideEdge, useDeleteMany, useMoveNodes } from '../api/map';
import type { MapSnapshot, Tag } from '../api/types';
import { GraphIcon, HandIcon, PointerIcon, UndoIcon } from '../components/icons';
import { EmptyState } from '../components/ui';
import { NODE_COLORS, topicColour } from '../lib/format';
import {
  frameBoxes, NODE_HEIGHT, NODE_WIDTH, overlapping, placeNodes, topicAt, topicsAfterDrop,
} from '../lib/layout';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useThemeStore } from '../store/themeStore';
import { toast } from '../store/toastStore';
import { useUiStore } from '../store/uiStore';
import { useUndoStore } from '../store/undoStore';
import { LinkEdge, type LinkFlowEdge } from './edges';
import { ResearchNode, type ResearchFlowNode, TopicGroupNode, type TopicFlowNode } from './nodes';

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

  const buildNodes = useCallback((): ResearchFlowNode[] => {
    const selected = new Set(useUiStore.getState().selection);
    return shownNodes.map((n) => ({
      id: n.id,
      type: 'research',
      position: positions.get(n.id) ?? { x: n.posX, y: n.posY },
      data: { node: n, tags: n.tagIds.map((id) => tagById.get(id)).filter((t): t is Tag => !!t) },
      draggable: canEdit,
      selected: selected.has(n.id),
      ...(highlight?.has(n.id) ? { className: 'rg-new' } : {}),
    }));
  }, [shownNodes, positions, tagById, canEdit, highlight]);

  const [nodes, setNodes, onNodesChange] = useNodesState<ResearchFlowNode>(buildNodes());
  useEffect(() => setNodes(buildNodes()), [buildNodes, setNodes]);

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

  const topicNodes: TopicFlowNode[] = useMemo(() => map.topics.filter((t) => frames.has(t.id)).map((t) => {
    const box = frames.get(t.id)!;
    return {
      id: `${TOPIC_PREFIX}${t.id}`,
      type: 'topic',
      position: { x: box.x, y: box.y },
      width: box.width,
      height: box.height,
      data: {
        name: t.name, color: topicColour(t.color), width: box.width, height: box.height,
        dropTarget: t.id === dropTarget, leaving: leaving.topics.has(t.id), canEdit,
      },
      draggable: canEdit,
      dragHandle: '.topic-handle',
      selectable: false,
      connectable: false,
      zIndex: -1,
    };
  }), [map.topics, frames, dropTarget, leaving, canEdit]);

  const allNodes = useMemo<FlowNode[]>(() => [
    ...topicNodes,
    ...(leaving.ids.size ? nodes.map((n) => (leaving.ids.has(n.id) ? { ...n, className: 'rg-leaving' } : n)) : nodes),
  ], [topicNodes, nodes, leaving]);

  const buildEdges = useCallback((): LinkFlowEdge[] => {
    const shown = new Set(shownNodes.map((n) => n.id));
    return map.edges
      .filter((e) => e.status !== 'REJECTED' && shown.has(e.sourceId) && shown.has(e.targetId))
      .map((e) => ({
        id: e.id,
        source: e.sourceId,
        target: e.targetId,
        type: 'link',
        markerEnd: { type: MarkerType.ArrowClosed, color: e.status === 'SUGGESTED' ? 'var(--rg-warning)' : 'var(--rg-edge)' },
        data: {
          edge: e, canEdit,
          onDecide: (id, accept) => decide.mutate({ id, accept }),
          onSelect: (id, additive) => selectEdgeRef.current(id, additive),
          onDelete: (id) => deleteMany.mutate({ nodeIds: [], edgeIds: [id] }, { onError: (e) => toast.error('Could not delete the link', e) }),
        },
      }));
  }, [map.edges, shownNodes, canEdit, decide, deleteMany]);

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
    moveNodes.mutate([...moves.values()], { onError: (e) => toast.error('Could not move the nodes', e) });
  }, [laidOut, live, moveNodes]);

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
    if (!exists) connect.mutate({ sourceId: c.source, targetId: c.target, type: 'RELATED' }, { onError: (e) => toast.error('Could not link the nodes', e) });
  }, [connect, map.edges]);

  const deleteSelected = useCallback(() => {
    const nodeIds = useUiStore.getState().selection;
    const edgeIds = edges.filter((e) => e.selected).map((e) => e.id);
    if (!canEdit || (nodeIds.length === 0 && edgeIds.length === 0)) return;
    if (nodeIds.length) setSelection([]);
    deleteMany.mutate({ nodeIds, edgeIds }, { onError: (e) => toast.error('Could not delete', e) });
  }, [canEdit, edges, deleteMany, setSelection]);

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

  return (
    <div className="absolute inset-0" onPointerDownCapture={onPointerDownCapture}>
      <ReactFlow<FlowNode, LinkFlowEdge>
        className={`rg-tool-${tool}`}
        nodes={allNodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onSelectionChange={onSelectionChange}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        onEdgeClick={onEdgeClick}
        zoomOnDoubleClick={false}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onNodeDragStop}
        onPaneClick={() => toggleEdge(null)}
        onConnect={canEdit ? onConnect : undefined}
        nodesConnectable={canEdit}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={28}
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
        minZoom={0.2}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} />
        {desktop && <Controls showInteractive={false} />}
        {wide && <MiniMap pannable zoomable nodeStrokeWidth={3} nodeBorderRadius={6} nodeColor={(n) => (n.type === 'topic' ? 'transparent' : (NODE_COLORS[(n as ResearchFlowNode).data.node.type] ?? NODE_COLORS.PAGE))} />}
      </ReactFlow>
      <CanvasToolbar tool={tool} onTool={setTool} />
      {hint && desktop && selection.length === 0 && (
        <p className="pointer-events-none absolute bottom-3 left-1/2 hidden -translate-x-1/2 rounded-md bg-surface/80 px-2 py-1 text-[11px] text-fg-subtle backdrop-blur lg:block">
          {tool !== 'select'
            ? 'Drag to move the board. Press V to select'
            : canEdit
              ? 'Double-click a node to open it. Drag on the board to select, Ctrl + click to add, drag from a dot to link, Delete to remove, Ctrl + Z to undo, Ctrl + Shift + Z to redo, Space + drag to move'
              : 'Double-click a node to open it. Drag on the board to select, Space + drag to move'}
        </p>
      )}
    </div>
  );
}

const TOOLS: { id: Tool; label: string; key: string; icon: typeof PointerIcon }[] = [
  { id: 'select', label: 'Select', key: 'V', icon: PointerIcon },
  { id: 'hand', label: 'Move the board', key: 'H', icon: HandIcon },
];

export function CanvasToolbar({ tool, onTool }: { tool: Tool; onTool: (tool: Tool) => void }) {
  const { canEdit } = useWorkspaceInfo();
  const canUndo = useUndoStore((s) => s.past.length > 0);
  const next = useUndoStore((s) => s.past[s.past.length - 1]?.label);
  const canRedo = useUndoStore((s) => s.future.length > 0);
  const again = useUndoStore((s) => s.future[s.future.length - 1]?.label);
  return (
    <div role="toolbar" aria-label="Canvas tools"
      className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 gap-0.5 rounded-xl border border-border bg-elevated p-1 shadow-card">
      {TOOLS.map((t) => (
        <button key={t.id} type="button" aria-label={t.label} aria-pressed={tool === t.id} title={`${t.label} (${t.key})`}
          onClick={() => onTool(t.id)}
          className={`relative flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${tool === t.id ? 'bg-accent-soft text-accent-text' : 'text-fg-muted hover:bg-surface-2 hover:text-fg'}`}>
          <t.icon size={16} />
          <span className="absolute bottom-0.5 right-1 text-[8px] font-semibold opacity-60">{t.key}</span>
        </button>
      ))}
      {canEdit && (
        <>
          <span className="mx-0.5 my-1.5 w-px bg-border" />
          <button type="button" aria-label="Undo" title={next ? `Undo ${next} (Ctrl + Z)` : 'Nothing to undo'} disabled={!canUndo}
            onClick={() => void useUndoStore.getState().undo()}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-35 disabled:hover:bg-transparent">
            <UndoIcon size={16} />
          </button>
          <button type="button" aria-label="Redo" title={again ? `Redo ${again} (Ctrl + Shift + Z)` : 'Nothing to redo'} disabled={!canRedo}
            onClick={() => void useUndoStore.getState().redo()}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-35 disabled:hover:bg-transparent">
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
