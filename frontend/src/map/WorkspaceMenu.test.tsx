import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Json, WorkspaceRole } from '../api/types';
import { experiment, workspace, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import { TOPIC_PALETTE } from '../lib/format';
import { useToastStore } from '../store/toastStore';
import { useUiStore } from '../store/uiStore';
import WorkspaceMenu from './WorkspaceMenu';

const base = `/api/v1/workspaces/${WID}`;

function serve() {
  const requests: { method: string; path: string; body: unknown }[] = [];
  server.use(
    mock.post(`${base}/samples/dropout-two-moons`, () => {
      requests.push({ method: 'POST', path: '/samples/dropout-two-moons', body: null });
      return HttpResponse.json({ nodeIds: ['n1'], experiment: experiment('x7') });
    }),
    mock.post(`${base}/topics`, async ({ request }) => {
      const body = await request.json();
      requests.push({ method: 'POST', path: '/topics', body });
      return HttpResponse.json({ id: 't1', ...(body as object), createdAt: '2026-12-03T10:00:00Z' });
    }),
    mock.patch(base, async ({ request }) => {
      const body = (await request.json()) as { settings: Json };
      requests.push({ method: 'PATCH', path: '', body });
      return HttpResponse.json(workspace(WID, { settings: body.settings }));
    }),
    mock.get(`${base}/map`, () => HttpResponse.json({ nodes: [], edges: [], topics: [] })),
    mock.get(`${base}/experiments`, () => HttpResponse.json([])),
    mock.get(`${base}/actions`, () => HttpResponse.json([])),
  );
  return requests;
}

async function openMenu(role: WorkspaceRole) {
  renderApp(<WorkspaceMenu workspace={workspace(WID, { name: 'Dropout study', myRole: role })} />, { role });
  await userEvent.click(screen.getByRole('button', { name: 'More' }));
  return screen.getAllByRole('menuitem').map((m) => m.textContent);
}

describe('workspace menu', () => {
  beforeEach(() => {
    useUiStore.getState().reset('graph');
    useToastStore.getState().clear();
  });

  it('the owner gets every entry', async () => {
    expect(await openMenu('OWNER')).toEqual([
      'Load Dropout sample', 'New topic', 'Export…', 'Share…', 'Telegram…', 'Workspace settings',
    ]);
  });

  it('an editor can change the map but not share or change settings', async () => {
    expect(await openMenu('EDITOR')).toEqual(['Load Dropout sample', 'New topic', 'Export…', 'Telegram…']);
  });

  it('a viewer can only export and link Telegram', async () => {
    expect(await openMenu('VIEWER')).toEqual(['Export…', 'Telegram…']);
    expect(screen.getByText('You can view this workspace but not change it.')).toBeInTheDocument();
  });

  it('loads the sample and opens its experiment', async () => {
    const requests = serve();
    await openMenu('EDITOR');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Load Dropout sample' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await waitFor(() => expect(useUiStore.getState().experimentId).toBe('x7'));
    expect(requests).toEqual([{ method: 'POST', path: '/samples/dropout-two-moons', body: null }]);
    expect(useToastStore.getState().toasts[0]).toMatchObject({ tone: 'success', message: 'Dropout sample loaded' });
  });

  it('a failed sample load is told in an error toast', async () => {
    server.use(mock.post(`${base}/samples/dropout-two-moons`, () =>
      HttpResponse.json({ status: 500, message: 'Runner is offline' }, { status: 500 })));
    await openMenu('EDITOR');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Load Dropout sample' }));
    await waitFor(() => expect(useToastStore.getState().toasts[0]?.tone).toBe('error'));
    expect(useToastStore.getState().toasts[0]!.message).toMatch(/^Could not load the Dropout sample/);
  });

  it('creates a topic with a colour from the design palette and says so', async () => {
    const requests = serve();
    await openMenu('OWNER');
    await userEvent.click(screen.getByRole('menuitem', { name: 'New topic' }));
    await userEvent.type(screen.getByLabelText('Name'), ' Datasets ');
    const swatches = within(screen.getByRole('group', { name: 'Colour' })).getAllByRole('button');
    expect(swatches.map((b) => b.style.background)).toEqual(TOPIC_PALETTE.map((c) => c.token));
    expect(screen.queryByLabelText('Custom colour')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pink' }));
    expect(screen.getByRole('button', { name: 'Pink' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(requests).toEqual([{ method: 'POST', path: '/topics', body: { name: 'Datasets', color: '#D46AA8' } }]));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New topic' })).not.toBeInTheDocument());
    expect(useToastStore.getState().toasts[0]).toMatchObject({ tone: 'success', message: 'Topic "Datasets" created' });
  });

  it('settings toggles auto-applying known fixes and keeps the other settings', async () => {
    const requests = serve();
    renderApp(<WorkspaceMenu workspace={workspace(WID, { settings: { theme: 'dark' } })} />);
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Workspace settings' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Apply known fixes without asking/ }));
    await waitFor(() => expect(requests).toEqual([
      { method: 'PATCH', path: '', body: { settings: { theme: 'dark', autoApplyKnownFixes: true } } },
    ]));
  });

  it('closes the menu on Escape', async () => {
    await openMenu('OWNER');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
