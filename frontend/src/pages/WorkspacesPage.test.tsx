import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Workspace } from '../api/types';
import { useAuthStore } from '../store/authStore';
import { tokens, workspace } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import WorkspacesPage from './WorkspacesPage';

function serve(start: Workspace[]) {
  let list = start;
  const requests: { method: string; path: string; body: unknown }[] = [];
  server.use(
    mock.get('/api/v1/workspaces', () => HttpResponse.json(list)),
    mock.post('/api/v1/workspaces', async ({ request }) => {
      const body = (await request.json()) as { name: string; description?: string };
      requests.push({ method: 'POST', path: '/workspaces', body });
      const made = workspace('new', { name: body.name, description: body.description ?? null });
      list = [...list, made];
      return HttpResponse.json(made, { status: 201 });
    }),
    mock.delete('/api/v1/workspaces/:id', ({ params }) => {
      requests.push({ method: 'DELETE', path: `/workspaces/${params.id}`, body: null });
      list = list.filter((w) => w.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return requests;
}

describe('workspaces page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().signOut();
  });

  it('greets the user and lists workspaces with links and roles', async () => {
    useAuthStore.getState().signIn(tokens());
    serve([
      workspace('w1', { name: 'Dropout study', description: 'Two moons' }),
      workspace('w2', { name: 'Shared reading', myRole: 'VIEWER' }),
    ]);
    renderApp(<WorkspacesPage />);
    expect(screen.getByRole('heading', { name: 'Hello, Ada' })).toBeInTheDocument();
    const link = await screen.findByRole('link', { name: /Dropout study/ });
    expect(link).toHaveAttribute('href', '/w/w1');
    expect(within(link).getByText('Two moons')).toBeInTheDocument();
    expect(within(link).getByText('Owner')).toBeInTheDocument();
    expect(screen.getByText(/^2 workspaces\./)).toBeInTheDocument();
    // only the owner may delete
    expect(screen.getByRole('button', { name: 'Delete Dropout study' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Shared reading' })).not.toBeInTheDocument();
  });

  it('shows an empty state when there are no workspaces', async () => {
    serve([]);
    renderApp(<WorkspacesPage />);
    expect(await screen.findByText('No workspaces yet')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your workspaces', level: 1 })).toBeInTheDocument();
  });

  it('creates a workspace with trimmed fields and clears the form', async () => {
    const requests = serve([]);
    renderApp(<WorkspacesPage />);
    await screen.findByText('No workspaces yet');
    const create = screen.getByRole('button', { name: 'Create workspace' });
    expect(create).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Name'), '  Dropout study ');
    await userEvent.click(create);
    await waitFor(() => expect(requests).toEqual([{ method: 'POST', path: '/workspaces', body: { name: 'Dropout study' } }]));
    expect(await screen.findByRole('link', { name: /Dropout study/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('');
  });

  it('shows the server message when creating fails', async () => {
    serve([]);
    server.use(mock.post('/api/v1/workspaces', () =>
      HttpResponse.json({ status: 400, message: 'Name is too long' }, { status: 400 })));
    renderApp(<WorkspacesPage />);
    await userEvent.type(screen.getByLabelText('Name'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Create workspace' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Name is too long');
    expect(screen.getByLabelText('Name')).toHaveValue('x');
  });

  it('deletes a workspace only after confirming in a dialog', async () => {
    const requests = serve([workspace('w1', { name: 'Dropout study' })]);
    renderApp(<WorkspacesPage />);
    const remove = await screen.findByRole('button', { name: 'Delete Dropout study' });
    await userEvent.click(remove);
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Delete workspace?' })).getByRole('button', { name: 'Keep it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests).toEqual([]);
    // focus goes back to the button that opened the dialog
    expect(remove).toHaveFocus();
    await userEvent.click(remove);
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Delete workspace?' })).getByRole('button', { name: 'Delete workspace' }));
    await waitFor(() => expect(requests).toEqual([{ method: 'DELETE', path: '/workspaces/w1', body: null }]));
    expect(await screen.findByText('No workspaces yet')).toBeInTheDocument();
  });
});
