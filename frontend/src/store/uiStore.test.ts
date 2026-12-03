import { beforeEach, describe, expect, it } from 'vitest';
import { useUiStore } from './uiStore';

describe('ui store selection', () => {
  beforeEach(() => useUiStore.getState().reset('graph'));

  it('one selected node opens the drawer, several do not', () => {
    useUiStore.getState().selectNode('a');
    expect(useUiStore.getState().selectedNodeId).toBe('a');
    useUiStore.getState().toggleSelected('b');
    expect(useUiStore.getState()).toMatchObject({ selection: ['a', 'b'], selectedNodeId: null });
    useUiStore.getState().toggleSelected('a');
    expect(useUiStore.getState()).toMatchObject({ selection: ['b'], selectedNodeId: 'b' });
  });

  it('selecting on the canvas does not open the drawer, a double-click (openNode) does', () => {
    const ui = () => useUiStore.getState();
    ui().setSelection(['a']);
    expect(ui().openNodeId).toBeNull();
    ui().openNode('a');
    expect(ui()).toMatchObject({ openNodeId: 'a', selection: ['a'] });
    ui().setSelection(['a']);
    expect(ui().openNodeId).toBe('a');
    ui().setSelection(['b']);
    expect(ui().openNodeId).toBeNull();
  });

  it('adding a second node or closing the drawer leaves the selection alone', () => {
    const ui = () => useUiStore.getState();
    ui().openNode('a');
    ui().toggleSelected('b');
    expect(ui()).toMatchObject({ openNodeId: null, selection: ['a', 'b'] });
    ui().openNode('a');
    ui().openNode(null);
    expect(ui()).toMatchObject({ openNodeId: null, selection: ['a'] });
  });

  it('a second double-click on the open node closes the drawer and keeps it selected', () => {
    const ui = () => useUiStore.getState();
    ui().toggleOpen('a');
    expect(ui().openNodeId).toBe('a');
    ui().toggleOpen('a');
    expect(ui()).toMatchObject({ openNodeId: null, selection: ['a'] });
    ui().toggleOpen('a');
    ui().toggleOpen('b');
    expect(ui()).toMatchObject({ openNodeId: 'b', selection: ['b'] });
  });

  it('list and search open the node they pick', () => {
    useUiStore.getState().selectNode('c');
    expect(useUiStore.getState().openNodeId).toBe('c');
    useUiStore.getState().jumpToNode('d');
    expect(useUiStore.getState().openNodeId).toBe('d');
  });

  it('an equal selection from the canvas does not replace the state', () => {
    useUiStore.getState().setSelection(['a', 'b']);
    const before = useUiStore.getState().selection;
    useUiStore.getState().setSelection(['a', 'b']);
    expect(useUiStore.getState().selection).toBe(before);
  });

  it('only one link label is open, and a second click closes it', () => {
    const { toggleEdge } = useUiStore.getState();
    toggleEdge('e1');
    toggleEdge('e2');
    expect(useUiStore.getState().openEdgeId).toBe('e2');
    toggleEdge('e2');
    expect(useUiStore.getState().openEdgeId).toBeNull();
  });
});
