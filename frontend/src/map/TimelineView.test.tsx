import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapSnapshot, TimelineEvent } from '../api/types';
import { useWorkspaceInfo } from '../lib/workspaceContext';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { node, tokens, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import TimelineView from './TimelineView';

// React Flow does not draw in jsdom; this stand-in lists what the canvas would show
vi.mock('./GraphView', () => ({
  default: function FakeGraph({ map, highlight }: { map: MapSnapshot; highlight?: Set<string> }) {
    const { canEdit } = useWorkspaceInfo();
    return (
      <ul aria-label="Replayed map" data-can-edit={String(canEdit)}>
        {map.nodes.map((n) => <li key={n.id} data-new={String(!!highlight?.has(n.id))}>{n.title}</li>)}
        {map.edges.map((e) => <li key={e.id}>{`${e.sourceId}->${e.targetId} ${e.status}`}</li>)}
      </ul>
    );
  },
}));

const at = (s: number) => `2026-12-01T10:00:0${s}Z`;
const events: TimelineEvent[] = [
  { id: 1, eventType: 'NODE_CREATED', entityType: 'NODE', entityId: 'a', actor: { kind: 'USER', id: 'u1', name: 'Ada' }, payload: { type: 'PAPER', title: 'Dropout' }, createdAt: at(1) },
  { id: 2, eventType: 'NODE_CREATED', entityType: 'NODE', entityId: 'b', actor: { kind: 'USER', id: 'u2', name: 'Grace' }, payload: { type: 'QUESTION', title: 'Does it help?' }, createdAt: at(2) },
  { id: 3, eventType: 'EDGE_CREATED', entityType: 'EDGE', entityId: 'e', actor: { kind: 'AGENT', id: 'ag', name: 'Linker' }, payload: { sourceId: 'a', targetId: 'b', type: 'ANSWERS', status: 'SUGGESTED' }, createdAt: at(3) },
];
const today: MapSnapshot = { nodes: [node('a', { title: 'Dropout' }), node('b', { title: 'Does it help?' })], edges: [], topics: [] };

/** Serves the events two per page, as the backend would with limit=2. */
function serve(list: TimelineEvent[]) {
  const asked: string[] = [];
  server.use(http.get(`/api/v1/workspaces/${WID}/timeline`, ({ request }) => {
    const url = new URL(request.url);
    asked.push(url.search);
    const after = Number(url.searchParams.get('afterId') ?? 0);
    const rest = list.filter((e) => e.id > after);
    const page = rest.slice(0, 2);
    return HttpResponse.json({ events: page, nextAfterId: rest.length > 2 ? page[1].id : null });
  }));
  return asked;
}

const shown = () => within(screen.getByRole('list', { name: 'Replayed map' })).getAllByRole('listitem').map((li) => li.textContent);
const position = () => screen.getByRole('slider', { name: 'Replay position' });

describe('timeline view', () => {
  beforeEach(() => {
    useUiStore.getState().reset('timeline');
    useAuthStore.getState().signIn(tokens());
  });

  it('loads every page and starts at the first change, read-only', async () => {
    const asked = serve(events);
    useUiStore.getState().openNode('a');
    renderApp(<TimelineView map={today} tags={[]} />);

    expect(await screen.findByText('You added the paper Dropout')).toBeInTheDocument();
    expect(asked).toHaveLength(2);
    expect(asked[1]).toContain('afterId=2');
    expect(shown()).toEqual(['Dropout']);
    expect(screen.getByRole('list', { name: 'Replayed map' })).toHaveAttribute('data-can-edit', 'false');
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Step back' })).toBeDisabled();
    // the drawer that was open in another view is closed
    expect(useUiStore.getState().openNodeId).toBeNull();
  });

  it('steps forward and back, and jumps with the slider', async () => {
    serve(events);
    renderApp(<TimelineView map={today} tags={[]} />);
    await screen.findByText('1 / 3');

    await userEvent.click(screen.getByRole('button', { name: 'Step forward' }));
    expect(screen.getByText('Grace added the question Does it help?')).toBeInTheDocument();
    expect(shown()).toEqual(['Dropout', 'Does it help?']);
    expect(screen.getByText('Does it help?')).toHaveAttribute('data-new', 'true');
    expect(screen.getByText('Dropout')).toHaveAttribute('data-new', 'false');

    fireEvent.change(position(), { target: { value: '2' } });
    expect(screen.getByText('Linker suggested a link: Dropout answers Does it help?')).toBeInTheDocument();
    expect(shown()).toContain('a->b SUGGESTED');
    expect(screen.getByRole('button', { name: 'Step forward' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Step back' }));
    expect(screen.getByText('2 / 3')).toBeInTheDocument();
    expect(shown()).toEqual(['Dropout', 'Does it help?']);
  });

  it('plays to the end at the chosen speed, then stops', async () => {
    serve(events);
    renderApp(<TimelineView map={today} tags={[]} />);
    await screen.findByText('1 / 3');

    await userEvent.click(screen.getByRole('button', { name: '4x' }));
    expect(screen.getByRole('button', { name: '4x' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('3 / 3')).toBeInTheDocument(), { timeout: 3000 });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument());
    expect(position()).toHaveValue('2');

    // play at the end starts over
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('shows an empty state when nothing has happened yet', async () => {
    serve([]);
    renderApp(<TimelineView map={{ nodes: [], edges: [], topics: [] }} tags={[]} />);
    expect(await screen.findByText('Nothing to replay yet')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Replay controls' })).not.toBeInTheDocument();
  });
});
