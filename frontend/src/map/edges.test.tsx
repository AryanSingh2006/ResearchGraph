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
}));

const { LinkEdge, borderPoint } = await import('./edges');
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
    await userEvent.click(screen.getByText('suggested: supports'));
    expect(screen.getByText('Both are about dropout')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Both are about dropout'));
    expect(screen.queryByText('Both are about dropout')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('suggested: supports'));
    await userEvent.click(screen.getByText('suggested: supports'));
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
});
