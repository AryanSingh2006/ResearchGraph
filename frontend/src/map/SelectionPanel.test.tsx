import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { MapSnapshot } from '../api/types';
import { edge, node, topic, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import SelectionPanel from './SelectionPanel';

const base = `/api/v1/workspaces/${WID}`;
const map: MapSnapshot = {
  nodes: [node('a', { title: 'Dropout paper' }), node('b', { title: 'Moons dataset', topicId: 't1' })],
  edges: [],
  topics: [topic('t1', 'Old topic')],
} as unknown as MapSnapshot;

function record() {
  const requests: { method: string; path: string; body: unknown }[] = [];
  server.use(
    mock.get(`${base}/tags`, () => HttpResponse.json([])),
    mock.all(`${base}/*`, async ({ request }) => {
      const body = request.method === 'GET' || request.method === 'DELETE' ? null : await request.json();
      const path = new URL(request.url).pathname.replace(base, '');
      requests.push({ method: request.method, path, body });
      if (path === '/topics') return HttpResponse.json(topic('t9', 'Regularisation'));
      return HttpResponse.json({});
    }),
  );
  return requests;
}

describe('selection panel', () => {
  it('lists the selected nodes and offers group actions, not the single-node fields', () => {
    record();
    renderApp(<SelectionPanel ids={['a', 'b']} map={map} />);
    expect(screen.getByText('2 nodes selected')).toBeInTheDocument();
    expect(screen.getByText('Dropout paper')).toBeInTheDocument();
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete 2 nodes/ })).toBeInTheDocument();
  });

  it('groups the nodes into a new topic', async () => {
    const requests = record();
    renderApp(<SelectionPanel ids={['a', 'b']} map={map} />);
    await userEvent.selectOptions(screen.getByLabelText('Topic for the selected nodes'), 'New topic...');
    await userEvent.type(screen.getByLabelText('New topic name'), 'Regularisation');
    await userEvent.click(screen.getByRole('button', { name: /Group as new topic/ }));
    await waitFor(() => expect(requests.filter((r) => r.method === 'PATCH')).toHaveLength(2));
    expect(requests).toContainEqual({ method: 'POST', path: '/topics', body: { name: 'Regularisation' } });
    expect(requests).toContainEqual({ method: 'PATCH', path: '/nodes/a', body: { topicId: 't9' } });
    expect(requests).toContainEqual({ method: 'PATCH', path: '/nodes/b', body: { topicId: 't9' } });
  });

  it('links exactly two nodes and takes nodes out of their topic', async () => {
    const requests = record();
    renderApp(<SelectionPanel ids={['a', 'b']} map={map} />);
    await userEvent.selectOptions(screen.getByLabelText('Link type'), 'SUPPORTS');
    await userEvent.click(screen.getByRole('button', { name: /Link them/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Take out of topic' }));
    await waitFor(() => expect(requests).toContainEqual({ method: 'PATCH', path: '/nodes/b', body: { clearTopic: true } }));
    expect(requests).toContainEqual({ method: 'POST', path: '/edges', body: { sourceId: 'a', targetId: 'b', type: 'SUPPORTS' } });
  });

  it('lists the links between two nodes and deletes one', async () => {
    const requests = record();
    const confirm = vi.spyOn(window, 'confirm');
    const linked = { ...map, edges: [edge('e1', 'a', 'b', { type: 'SUPPORTS' })] } as MapSnapshot;
    renderApp(<SelectionPanel ids={['a', 'b']} map={linked} />);
    expect(screen.queryByRole('button', { name: /Link them/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Dropout paper to Moons dataset/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete link Supports' }));
    await waitFor(() => expect(requests).toContainEqual({ method: 'DELETE', path: '/edges/e1', body: null }));
    expect(confirm).not.toHaveBeenCalled();
  });

  it('viewers only see the list', () => {
    record();
    renderApp(<SelectionPanel ids={['a', 'b']} map={map} />, { role: 'VIEWER' });
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument();
  });
});
