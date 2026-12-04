import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { keys } from '../api/keys';
import { action, WID } from '../test/fixtures';
import { renderApp, testQueryClient } from '../test/render';
import { server } from '../test/server';
import Approvals, { packageList } from './Approvals';

const base = `/api/v1/workspaces/${WID}`;

function withQueue() {
  const client = testQueryClient();
  client.setQueryData(keys.actions(WID), [
    action('run', { payload: { params: { dropout: 0.5 }, packages: { numpy: '2.2.6' }, script: 'print(1)\nprint(2)' } }),
    action('done', { status: 'DONE' }),
  ]);
  server.use(mock.get(`${base}/actions`, () => HttpResponse.json(client.getQueryData(keys.actions(WID)))));
  return client;
}

describe('approvals', () => {
  it('shows only waiting actions with what they will do', async () => {
    renderApp(<Approvals />, { client: withQueue() });
    expect(await screen.findByText('Run experiment')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText(/dropout=0.5/)).toBeInTheDocument();
    expect(screen.getByText(/numpy 2.2.6/)).toBeInTheDocument();
    expect(screen.getByText('Script (2 lines)')).toBeInTheDocument();
  });

  it('approve and reject call their endpoints', async () => {
    const calls: string[] = [];
    server.use(
      mock.post(`${base}/actions/:id/:decision`, ({ params }) => {
        calls.push(`${params.id}/${params.decision}`);
        return HttpResponse.json(action(String(params.id), { status: params.decision === 'approve' ? 'QUEUED' : 'REJECTED' }));
      }),
    );
    renderApp(<Approvals />, { client: withQueue() });
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(calls).toEqual(['run/approve']));
    expect(await screen.findByText('Nothing waiting for you')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Approved: run experiment');
  });

  it('redirect sends instructions and the edited payload', async () => {
    let body: unknown;
    server.use(mock.post(`${base}/actions/run/redirect`, async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(action('run', { redirected: true }));
    }));
    renderApp(<Approvals />, { client: withQueue() });
    await userEvent.click(await screen.findByRole('button', { name: 'Redirect' }));
    await userEvent.type(screen.getByLabelText('Instructions'), 'Less dropout');
    const payload = screen.getByLabelText('Payload changes (JSON)');
    await userEvent.clear(payload);
    await userEvent.type(payload, '{{"params": {{"dropout": 0.2}}');
    await userEvent.click(screen.getAllByRole('button', { name: 'Redirect' }).at(-1)!);
    await waitFor(() => expect(body).toEqual({ instructions: 'Less dropout', payload: { params: { dropout: 0.2 } } }));
  });

  it('redirect refuses a payload that is not a JSON object', async () => {
    renderApp(<Approvals />, { client: withQueue() });
    await userEvent.click(await screen.findByRole('button', { name: 'Redirect' }));
    await userEvent.type(screen.getByLabelText('Instructions'), 'x');
    const payload = screen.getByLabelText('Payload changes (JSON)');
    await userEvent.clear(payload);
    await userEvent.type(payload, 'not json');
    await userEvent.click(screen.getAllByRole('button', { name: 'Redirect' }).at(-1)!);
    expect(await screen.findByText(/must be a JSON object/)).toBeInTheDocument();
  });

  it('viewers see the queue but no buttons', async () => {
    renderApp(<Approvals />, { client: withQueue(), role: 'VIEWER' });
    expect(await screen.findByText('Run experiment')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.getByText('An editor or the owner decides on this.')).toBeInTheDocument();
  });

  it('reads packages as a list or a map', () => {
    expect(packageList(['numpy'])).toEqual(['numpy']);
    expect(packageList({ numpy: '2.2.6' })).toEqual(['numpy 2.2.6']);
    expect(packageList(undefined)).toEqual([]);
  });

  it('does not claim nothing is waiting when the list failed to load', async () => {
    server.use(mock.get(`${base}/actions`, () => HttpResponse.json({ status: 503, message: 'down' }, { status: 503 })));
    renderApp(<Approvals />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server");
    expect(screen.queryByText('Nothing waiting for you')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
