import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { edge } from '../test/fixtures';

// the label renderer needs a live React Flow store; here only the label itself is under test
vi.mock('@xyflow/react', () => ({
  BaseEdge: ({ style }: { style: { strokeDasharray?: string } }) => <path data-testid="line" data-dash={style.strokeDasharray ?? ''} />,
  EdgeLabelRenderer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  getBezierPath: () => ['M0 0', 0, 0],
  useInternalNode: (id: string) => ({
    internals: { positionAbsolute: id === 'a' ? { x: 0, y: 0 } : { x: 400, y: 0 } }, measured: { width: 200, height: 100 },
  }),
  Position: { Top: 'top', Right: 'right', Bottom: 'bottom', Left: 'left' },
  useReactFlow: () => ({ getNodes: () => [] }),
  useViewportStore: <T,>(select: (s: { transform: [number, number, number] }) => T) => select({ transform: [0, 0, 1] }),
}));

const { LinkEdge, borderPoint, freeLabelPoint } = await import('./edges');
const { levelOf } = await import('./zoom');
const { edgeName, focusRules } = await import('./GraphView');
const { useUiStore } = await import('../store/uiStore');

function renderEdge(status: 'SUGGESTED' | 'ACCEPTED', canEdit = true, selected = false) {
  const onDecide = vi.fn();
  const onSelect = vi.fn();
  const onDelete = vi.fn();
  const props = {
    id: 'e', source: 'a', target: 'b', sourceX: 0, sourceY: 0, targetX: 10, targetY: 10, selected,
    data: {
      edge: edge('e', 'a', 'b', { status, type: 'SUPPORTS', reason: 'Both are about dropout' }), canEdit, onDecide, onSelect, onDelete,
    },
  } as unknown as Parameters<typeof LinkEdge>[0];
  render(<svg><LinkEdge {...props} /></svg>);
  return Object.assign(onDecide, { onSelect, onDelete });
}

describe('link edge', () => {
  it('suggested links are dashed and can be accepted or rejected', async () => {
    const onDecide = renderEdge('SUGGESTED');
    expect(screen.getByTestId('line').dataset.dash).not.toBe('');
    await userEvent.click(screen.getByRole('button', { name: 'Accept link' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reject link' }));
    expect(onDecide.mock.calls).toEqual([['e', true], ['e', false]]);
  });

  it('shows the reason on tap and folds it again on a second tap, also on the reason itself', async () => {
    useUiStore.setState({ openEdgeId: null });
    renderEdge('SUGGESTED');
    await userEvent.click(screen.getByRole('button', { name: 'Suggested: supports' }));
    expect(screen.getByText('Both are about dropout')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Both are about dropout'));
    expect(screen.queryByText('Both are about dropout')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Suggested: supports' }));
    await userEvent.click(screen.getByRole('button', { name: 'Suggested: supports' }));
    expect(screen.queryByText('Both are about dropout')).not.toBeInTheDocument();
  });

  it('accepting does not also unfold the reason', async () => {
    useUiStore.setState({ openEdgeId: null });
    renderEdge('SUGGESTED');
    await userEvent.click(screen.getByRole('button', { name: 'Accept link' }));
    expect(screen.queryByText('Both are about dropout')).not.toBeInTheDocument();
  });

  it('attaches to the side of the node that faces the other node', () => {
    const box = { x: 0, y: 0, w: 200, h: 100 };
    expect(borderPoint(box, { x: 500, y: 50 })).toEqual({ x: 200, y: 50, position: 'right' });
    expect(borderPoint(box, { x: -300, y: 50 })).toEqual({ x: 0, y: 50, position: 'left' });
    expect(borderPoint(box, { x: 100, y: 600 })).toEqual({ x: 100, y: 100, position: 'bottom' });
    expect(borderPoint(box, { x: 100, y: -600 })).toEqual({ x: 100, y: 0, position: 'top' });
  });

  it('accepted links are solid without buttons', () => {
    renderEdge('ACCEPTED');
    expect(screen.getByTestId('line').dataset.dash).toBe('');
    expect(screen.queryByRole('button', { name: 'Accept link' })).not.toBeInTheDocument();
  });

  it('viewers cannot decide', () => {
    renderEdge('SUGGESTED', false);
    expect(screen.queryByRole('button', { name: 'Accept link' })).not.toBeInTheDocument();
  });

  it('a click on the label selects the link, Ctrl + click adds it to the selection', async () => {
    useUiStore.setState({ openEdgeId: null });
    const { onSelect } = renderEdge('ACCEPTED');
    await userEvent.click(screen.getByText('supports'));
    const user = userEvent.setup();
    await user.keyboard('{Control>}');
    await user.click(screen.getByText('supports'));
    await user.keyboard('{/Control}');
    expect(onSelect.mock.calls).toEqual([['e', false], ['e', true]]);
  });

  it('a selected link shows a delete button, only for editors', async () => {
    const { onDelete } = renderEdge('ACCEPTED', true, true);
    await userEvent.click(screen.getByRole('button', { name: 'Delete link' }));
    expect(onDelete).toHaveBeenCalledWith('e');
  });

  it('no delete button on an unselected link or for viewers', () => {
    useUiStore.setState({ openEdgeId: null });
    renderEdge('ACCEPTED');
    renderEdge('ACCEPTED', false, true);
    expect(screen.queryByRole('button', { name: 'Delete link' })).not.toBeInTheDocument();
  });

  it('moves the label along the line until it no longer covers a node, and gives up when there is no room', () => {
    const line: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }, { x: 300, y: 0 },
    ];
    const size = { w: 40, h: 20 };
    expect(freeLabelPoint(line, size, [])).toEqual({ x: 150, y: 0 });
    // a node over the middle pushes the label towards one end
    const moved = freeLabelPoint(line, size, [{ x: 120, y: -30, w: 60, h: 60 }])!;
    expect(moved.x < 100 || moved.x > 200).toBe(true);
    // the whole line under a node: no place for it
    expect(freeLabelPoint(line, size, [{ x: -50, y: -50, w: 400, h: 100 }])).toBeNull();
  });
});

describe('zoom levels and focus', () => {
  it('shows full cards close up, titles in between and blocks far out', () => {
    expect(levelOf(1)).toBe('near');
    expect(levelOf(0.6)).toBe('near');
    expect(levelOf(0.45)).toBe('mid');
    expect(levelOf(0.2)).toBe('far');
  });

  it('lifts the focused node, its neighbours and the links between them', () => {
    const css = focusRules('n1', { nodes: ['n2'], edges: ['e1'] });
    expect(css).toContain('.react-flow__node[data-id="n1"]');
    expect(css).toContain('.react-flow__node[data-id="n2"]');
    expect(css).toContain('.react-flow__edge[data-id="e1"] .react-flow__edge-path');
    expect(css).toContain('[data-edge-label="e1"]');
    expect(focusRules('lonely', undefined)).not.toContain('react-flow__edge');
  });
});

describe('edge name', () => {
  it('reads a link as a sentence with the node titles', () => {
    const titles = new Map([['a', 'Dropout paper'], ['b', 'Run 1 result']]);
    expect(edgeName(edge('e', 'a', 'b', { type: 'PRODUCED', label: null }), titles)).toBe('Dropout paper produced Run 1 result');
    expect(edgeName(edge('e', 'a', 'b', { type: 'RELATED_TO', label: null, status: 'SUGGESTED' }), titles))
      .toBe('Dropout paper related to Run 1 result (suggested)');
  });
});
