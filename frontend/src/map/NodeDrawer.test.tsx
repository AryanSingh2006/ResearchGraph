import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { Action, NodeDetail } from '../api/types';
import { action, nodeDetail, tag, topic, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import { useUiStore } from '../store/uiStore';
import NodeDrawer from './NodeDrawer';

const base = `/api/v1/workspaces/${WID}`;

function serve(detail: NodeDetail, actions: Action[] = []) {
  const requests: { method: string; path: string; body: unknown }[] = [];
  let current = detail;
  server.use(
    mock.get(`${base}/nodes/n1`, () => HttpResponse.json(current)),
    mock.get(`${base}/actions`, () => HttpResponse.json(actions)),
    mock.get(`${base}/tags`, () => HttpResponse.json([tag('t1', 'regularisation'), tag('t2', 'baseline')])),
    mock.all(`${base}/*`, async ({ request }) => {
      const body = request.method === 'GET' || request.method === 'DELETE' ? null : await request.json();
      requests.push({ method: request.method, path: new URL(request.url).pathname.replace(base, ''), body });
      if (request.method === 'PATCH') {
        // a saved change gives the node a new updatedAt, as the server does
        current = { ...current, ...(body as object), updatedAt: new Date(Date.parse(current.updatedAt) + 1000).toISOString() };
      }
      if (request.url.endsWith('/notes')) {
        current = { ...current, notes: [...current.notes, { id: 'note1', nodeId: 'n1', authorId: 'u1', kind: 'NOTE',
          body: (body as { body: string }).body, quote: null, createdAt: current.createdAt, updatedAt: current.createdAt }] };
      }
      return HttpResponse.json(current);
    }),
  );
  return requests;
}

describe('node drawer', () => {
  it('adds a note', async () => {
    const requests = serve(nodeDetail('n1', { title: 'Dropout paper' }));
    renderApp(<NodeDrawer nodeId="n1" topics={[]} />);
    await userEvent.type(await screen.findByLabelText('Note text'), 'Check table 2');
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }));
    await waitFor(() => expect(requests).toContainEqual(
      { method: 'POST', path: '/nodes/n1/notes', body: { kind: 'NOTE', body: 'Check table 2' } }));
    expect(await screen.findByText('Check table 2')).toBeInTheDocument();
  });

  it('toggles tags with one PUT of the whole list', async () => {
    const requests = serve(nodeDetail('n1', { tags: [tag('t1', 'regularisation')] }));
    renderApp(<NodeDrawer nodeId="n1" topics={[]} />);
    await userEvent.click(await screen.findByRole('button', { name: 'baseline' }));
    await waitFor(() => expect(requests).toContainEqual(
      { method: 'PUT', path: '/nodes/n1/tags', body: { tagIds: ['t1', 't2'] } }));
  });

  it('moves the node to another topic, or out of all topics', async () => {
    const requests = serve(nodeDetail('n1', { topicId: 'a' }));
    renderApp(<NodeDrawer nodeId="n1" topics={[topic('a', 'Regularisation'), topic('b', 'Datasets')]} />);
    const select = await screen.findByLabelText('Topic');
    await userEvent.selectOptions(select, 'b');
    await userEvent.selectOptions(select, '');
    await waitFor(() => expect(requests.filter((r) => r.method === 'PATCH').map((r) => r.body))
      .toEqual([{ topicId: 'b' }, { clearTopic: true }]));
  });

  it('closes on a press outside, but not on the open node or inside the drawer', async () => {
    serve(nodeDetail('n1', { title: 'Dropout paper' }));
    useUiStore.getState().selectNode('n1');
    renderApp(
      <>
        <div className="react-flow__node" data-id="n1">open node</div>
        <div>board</div>
        <NodeDrawer nodeId="n1" topics={[]} />
      </>,
    );
    await userEvent.click(await screen.findByDisplayValue('Dropout paper'));
    await userEvent.click(screen.getByText('open node'));
    expect(useUiStore.getState().openNodeId).toBe('n1');
    await userEvent.click(screen.getByText('board'));
    expect(useUiStore.getState().openNodeId).toBeNull();
  });

  it('stays open on a press outside while there are unsaved edits, and closes again once they are cancelled', async () => {
    serve(nodeDetail('n1', { title: 'Dropout paper' }));
    useUiStore.getState().selectNode('n1');
    renderApp(
      <>
        <div>board</div>
        <NodeDrawer nodeId="n1" topics={[]} />
      </>,
    );
    await userEvent.type(await screen.findByDisplayValue('Dropout paper'), ' (2014)');
    await userEvent.click(screen.getByText('board'));
    expect(useUiStore.getState().openNodeId).toBe('n1');
    expect(screen.getByDisplayValue('Dropout paper (2014)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByText('board'));
    expect(useUiStore.getState().openNodeId).toBeNull();
  });

  it('keeps a title edit when the topic is changed', async () => {
    serve(nodeDetail('n1', { title: 'Dropout paper', topicId: 'a' }));
    renderApp(<NodeDrawer nodeId="n1" topics={[topic('a', 'Regularisation'), topic('b', 'Datasets')]} />);
    await userEvent.type(await screen.findByDisplayValue('Dropout paper'), ' (2014)');
    await userEvent.selectOptions(screen.getByLabelText('Topic'), 'b');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByDisplayValue('Dropout paper (2014)')).toBeInTheDocument();
  });

  it('deletes the node straight away and closes the drawer', async () => {
    const requests = serve(nodeDetail('n1', { title: 'Dropout paper' }));
    const confirm = vi.spyOn(window, 'confirm');
    useUiStore.getState().selectNode('n1');
    renderApp(<NodeDrawer nodeId="n1" topics={[]} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete node' }));
    await waitFor(() => expect(requests).toContainEqual({ method: 'DELETE', path: '/nodes/n1', body: null }));
    expect(confirm).not.toHaveBeenCalled();
    expect(useUiStore.getState().openNodeId).toBeNull();
    // the drawer is gone, so the outcome and the way back come in a toast
    const told = await screen.findByRole('status');
    expect(told).toHaveTextContent(/^Deleted "/);
    expect(within(told).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('does not offer a second summary while the Reader is still on this node', async () => {
    const summarising = action('a1', { taskType: 'SUMMARISE', status: 'RUNNING', payload: { nodeIds: ['n1'] } });
    serve(nodeDetail('n1', { title: 'Dropout paper' }), [summarising]);
    renderApp(<NodeDrawer nodeId="n1" topics={[]} />);
    expect(await screen.findByRole('button', { name: 'Reader is summarising…' })).toBeDisabled();
  });

  it('offers a summary again once the earlier one has finished', async () => {
    const requests = serve(nodeDetail('n1', { title: 'Dropout paper' }),
      [action('a1', { taskType: 'SUMMARISE', status: 'DONE', payload: { nodeIds: ['n1'] } }),
        action('a2', { taskType: 'SUMMARISE', status: 'RUNNING', payload: { nodeIds: ['n2'] } })]);
    renderApp(<NodeDrawer nodeId="n1" topics={[]} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Summarise with Reader' }));
    await waitFor(() => expect(requests).toContainEqual(
      { method: 'POST', path: '/tasks', body: { taskType: 'SUMMARISE', nodeIds: ['n1'] } }));
  });

  it('is read-only for viewers', async () => {
    serve(nodeDetail('n1', { title: 'Dropout paper' }));
    renderApp(<NodeDrawer nodeId="n1" topics={[]} />, { role: 'VIEWER' });
    expect(await screen.findByDisplayValue('Dropout paper')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Add note' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete node' })).not.toBeInTheDocument();
  });
});
