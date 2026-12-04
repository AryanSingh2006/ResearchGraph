import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { Action } from '../api/types';
import { action, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import Feed from './Feed';

const base = `/api/v1/workspaces/${WID}`;

function serve(actions: Action[]) {
  server.use(mock.get(`${base}/actions`, () => HttpResponse.json(actions)));
}

describe('live feed', () => {
  it('lists each action with its agent, summary, task and reward', async () => {
    serve([
      action('a1', { agentName: 'Reader', taskType: 'SUMMARISE', status: 'DONE', summary: 'Summarised Dropout paper', reward: 0.75 }),
      action('a2', { agentName: 'Linker', taskType: 'SUGGEST_LINKS', status: 'RUNNING', summary: null, redirected: true }),
    ]);
    renderApp(<Feed />);
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText('Summarised Dropout paper')).toBeInTheDocument();
    expect(within(items[0]).getByText(/reward 0.75/)).toBeInTheDocument();
    // without a summary the task name stands in
    expect(within(items[1]).getAllByText(/Suggest links/).length).toBeGreaterThan(0);
    expect(within(items[1]).getByText(/redirected/)).toBeInTheDocument();
  });

  it('expands an entry to show its payload and result', async () => {
    serve([action('a1', { status: 'DONE', payload: { nodeIds: ['n1'] }, result: { created: 3 } })]);
    renderApp(<Feed />);
    const toggle = await screen.findByRole('button', { expanded: false });
    expect(screen.queryByText(/"created": 3/)).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/"created": 3/)).toBeInTheDocument();
    expect(screen.getByText(/"n1"/)).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.queryByText(/"created": 3/)).not.toBeInTheDocument();
  });

  it('shows the error of a failed action without expanding it', async () => {
    serve([action('a1', { status: 'FAILED', result: { error: 'Ollama did not answer in time' } })]);
    renderApp(<Feed />);
    expect(await screen.findByText('Ollama did not answer in time')).toBeInTheDocument();
  });

  it('shows an empty state when nothing has happened', async () => {
    serve([]);
    renderApp(<Feed />);
    expect(await screen.findByText('No agent activity yet')).toBeInTheDocument();
  });

  it('shows the server message when the feed cannot load', async () => {
    server.use(mock.get(`${base}/actions`, () =>
      HttpResponse.json({ status: 403, message: 'You do not have access to this workspace' }, { status: 403 })));
    renderApp(<Feed />);
    expect(await screen.findByRole('alert')).toHaveTextContent('You do not have access to this workspace');
  });
});
