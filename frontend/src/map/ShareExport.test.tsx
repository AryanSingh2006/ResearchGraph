import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileName } from '../api/export';
import type { Member, ShareLink, Workspace } from '../api/types';
import SharedPage from '../pages/SharedPage';
import { edge, node, topic, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import { useUiStore } from '../store/uiStore';
import ExportDialog from './ExportDialog';
import ShareDialog from './ShareDialog';
import TelegramDialog from './TelegramDialog';

const base = `/api/v1/workspaces/${WID}`;
const workspace = { id: WID, name: 'Dropout study', myRole: 'OWNER' } as Workspace;

afterEach(() => vi.restoreAllMocks());

describe('export dialog', () => {
  it('downloads the chosen format under the name the server gives', async () => {
    let asked = '';
    server.use(mock.get(`${base}/export`, ({ request }) => {
      asked = new URL(request.url).searchParams.get('format') ?? '';
      return new HttpResponse('%PDF-1.7', {
        headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="dropout-study-2026-12-04.pdf"' },
      });
    }));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderApp(<ExportDialog wid={WID} name="Dropout study" onClose={() => {}} />);
    await userEvent.click(screen.getByLabelText(/^PDF/));
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Saved dropout-study-2026-12-04.pdf');
    expect(asked).toBe('pdf');
    expect(click).toHaveBeenCalledOnce();
  });

  it('shows the server message when the export fails', async () => {
    server.use(mock.get(`${base}/export`, () =>
      HttpResponse.json({ status: 403, message: 'You do not have access to this workspace' }, { status: 403 })));
    renderApp(<ExportDialog wid={WID} name="Dropout study" onClose={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You do not have access to this workspace');
  });

  it('reads the file name from the header', () => {
    expect(fileName('attachment; filename="a-b.md"')).toBe('a-b.md');
    expect(fileName(undefined)).toBeNull();
  });
});

describe('share dialog', () => {
  function serve() {
    const requests: { method: string; path: string; body: unknown }[] = [];
    let members: Member[] = [
      { userId: 'u1', email: 'owner@example.com', displayName: 'Olive Owner', role: 'OWNER', joinedAt: '2026-01-01T00:00:00Z' },
      { userId: 'u2', email: 'ed@example.com', displayName: 'Ed Editor', role: 'EDITOR', joinedAt: '2026-01-02T00:00:00Z' },
    ];
    let links: ShareLink[] = [];
    server.use(
      mock.get(`${base}/members`, () => HttpResponse.json(members)),
      mock.get(`${base}/share-links`, () => HttpResponse.json(links)),
      mock.all(`${base}/*`, async ({ request }) => {
        const path = new URL(request.url).pathname.replace(base, '');
        const body = request.method === 'POST' || request.method === 'PATCH' ? await request.json() : null;
        requests.push({ method: request.method, path, body });
        if (request.method === 'POST' && path === '/share-links') {
          links = [{ id: 'l1', token: 'tok123', path: '/api/v1/shared/tok123', expiresAt: null, revoked: false, createdAt: '2026-12-04T10:00:00Z' }];
          return HttpResponse.json(links[0], { status: 201 });
        }
        if (request.method === 'DELETE' && path === '/share-links/l1') {
          links = [{ ...links[0], revoked: true }];
          return new HttpResponse(null, { status: 204 });
        }
        if (request.method === 'DELETE' && path === '/members/u2') {
          members = members.filter((m) => m.userId !== 'u2');
          return new HttpResponse(null, { status: 204 });
        }
        return HttpResponse.json({}, { status: request.method === 'POST' ? 201 : 200 });
      }),
    );
    return requests;
  }

  it('invites, changes roles and removes members', async () => {
    const requests = serve();
    renderApp(<ShareDialog workspace={workspace} onClose={() => {}} />);
    expect(await screen.findByText('Ed Editor')).toBeInTheDocument();
    expect(screen.queryByLabelText('Role of Olive Owner')).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Email'), 'vi@example.com');
    await userEvent.selectOptions(screen.getByLabelText('Role for the new member'), 'VIEWER');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.selectOptions(screen.getByLabelText('Role of Ed Editor'), 'VIEWER');
    await userEvent.click(screen.getByRole('button', { name: 'Remove Ed Editor' }));

    await waitFor(() => expect(screen.queryByText('Ed Editor')).not.toBeInTheDocument());
    expect(requests).toContainEqual({ method: 'POST', path: '/members', body: { email: 'vi@example.com', role: 'VIEWER' } });
    expect(requests).toContainEqual({ method: 'PATCH', path: '/members/u2', body: { role: 'VIEWER' } });
  });

  it('creates a public link with an expiry and revokes it', async () => {
    const requests = serve();
    renderApp(<ShareDialog workspace={workspace} onClose={() => {}} />);
    expect(await screen.findByText('No active links.')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Link expiry'), '7');
    await userEvent.click(screen.getByRole('button', { name: 'Create link' }));
    expect(await screen.findByDisplayValue(`${window.location.origin}/s/tok123`)).toBeInTheDocument();
    expect(requests).toContainEqual({ method: 'POST', path: '/share-links', body: { expiresInDays: 7 } });

    await userEvent.click(screen.getByRole('button', { name: 'Revoke link' }));
    expect(await screen.findByText('No active links.')).toBeInTheDocument();
  });
});

describe('shared page', () => {
  const renderShared = () => renderApp(
    <Routes><Route path="/s/:token" element={<SharedPage />} /></Routes>, { route: '/s/tok123', role: 'VIEWER' });

  it('shows the shared map read-only, with accepted links only', async () => {
    server.use(mock.get('/api/v1/shared/tok123', () => HttpResponse.json({
      workspaceId: WID, name: 'Dropout study', description: 'Shared for the reading group', expiresAt: null,
      map: {
        nodes: [node('a', { title: 'Dropout paper', summary: 'Less overfitting.' }), node('b', { title: 'Moons dataset' })],
        edges: [edge('e1', 'a', 'b', { status: 'ACCEPTED', label: 'uses' }), edge('e2', 'b', 'a', { status: 'SUGGESTED' })],
        topics: [topic('t1', 'Regularisation')],
      },
    })));
    renderShared();

    expect(await screen.findByRole('heading', { name: 'Dropout study' })).toBeInTheDocument();
    expect(screen.getByText('Read-only')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start a map' })).toHaveAttribute('href', '/register');
    expect(screen.getByText(/1 link$/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'On this map' })).toHaveTextContent('2 papers');

    useUiStore.getState().openNode('a');
    const panel = await screen.findByRole('complementary', { name: 'Node details' });
    expect(within(panel).getByText('Less overfitting.')).toBeInTheDocument();
    expect(within(panel).getByRole('listitem')).toHaveTextContent('usesMoons dataset');
  });

  it('explains an expired or revoked link', async () => {
    server.use(mock.get('/api/v1/shared/tok123', () =>
      HttpResponse.json({ status: 404, message: 'Share link not found' }, { status: 404 })));
    renderShared();
    expect(await screen.findByText('This link does not work')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open ResearchGraph' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('Read-only')).not.toBeInTheDocument();
  });
});

describe('telegram dialog', () => {
  it('explains when the server has no bot', async () => {
    server.use(mock.get('/api/v1/notify/telegram', () =>
      HttpResponse.json({ enabled: false, botUsername: null, linked: false, linkedAt: null })));
    renderApp(<TelegramDialog onClose={() => {}} />);
    expect(await screen.findByText(/TELEGRAM_BOT_TOKEN/)).toBeInTheDocument();
  });

  it('opens the bot link and shows when the chat is linked', async () => {
    let linked = false;
    server.use(
      mock.get('/api/v1/notify/telegram', () =>
        HttpResponse.json({ enabled: true, botUsername: 'rg_bot', linked, linkedAt: null })),
      mock.post('/api/v1/notify/telegram/link', () => {
        linked = true;
        return HttpResponse.json({ code: 'abc', url: 'https://t.me/rg_bot?start=abc', expiresAt: '2026-12-04T10:10:00Z' });
      }),
    );
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    renderApp(<TelegramDialog onClose={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Link Telegram' }));

    expect(open).toHaveBeenCalledWith('https://t.me/rg_bot?start=abc', '_blank', 'noopener');
    expect(await screen.findByText('Linked', {}, { timeout: 5000 })).toBeInTheDocument();
  });
});
