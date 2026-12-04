import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { Action } from '../api/types';
import { action, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import Feed, { plainError, withoutAgentPrefix } from './Feed';

const base = `/api/v1/workspaces/${WID}`;

function serve(actions: Action[]) {
  server.use(mock.get(`${base}/actions`, () => HttpResponse.json(actions)));
}

describe('live feed', () => {
  it('drops the agent name the summary repeats', async () => {
    expect(withoutAgentPrefix('Critic: compare results with the paper', 'Critic')).toBe('Compare results with the paper');
    expect(withoutAgentPrefix('Summarised Dropout paper', 'Reader')).toBe('Summarised Dropout paper');
    serve([action('a1', { agentName: 'Critic', status: 'DONE', summary: 'Critic: compare results' })]);
    renderApp(<Feed />);
    expect(await screen.findByText('Compare results')).toBeInTheDocument();
  });


  it('lists each action with its agent, summary, task and reward', async () => {
    serve([
      action('a1', { agentName: 'Reader', taskType: 'SUMMARISE', status: 'DONE', summary: 'Summarised Dropout paper', reward: 0.75 }),
      action('a2', { agentName: 'Linker', taskType: 'SUGGEST_LINKS', status: 'RUNNING', summary: null, redirected: true }),
    ]);
    renderApp(<Feed />);
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText('Summarised Dropout paper')).toBeInTheDocument();
    expect(within(items[0]).getByText(/reward/)).toBeInTheDocument();
    expect(within(items[0]).getByText('0.75')).toBeInTheDocument();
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

  it('turns an unreachable local model into a plain next step, and keeps the raw text in the details', async () => {
    const raw = 'Ollama call /api/embed failed: I/O error on POST request for "http://localhost:11434/api/embed": null';
    serve([action('a1', { status: 'FAILED', result: { error: raw } })]);
    renderApp(<Feed />);
    expect(await screen.findByText(/Could not reach the local model \(Ollama\)\. Start Ollama/)).toBeInTheDocument();
    expect(screen.queryByText(raw)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByText(/I\/O error on POST request/)).toBeInTheDocument();
  });

  it('leaves errors it does not know as they are', () => {
    expect(plainError('Script exited with code 1')).toBe('Script exited with code 1');
    expect(plainError('Runner call failed: Connection refused')).toMatch(/^Could not reach the experiment runner/);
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

  it('offers a retry that recovers from a failed load', async () => {
    let calls = 0;
    server.use(mock.get(`${base}/actions`, () => {
      calls += 1;
      return calls === 1
        ? HttpResponse.json({ status: 500, message: 'Database is starting' }, { status: 500 })
        : HttpResponse.json([action('a1', { status: 'DONE', summary: 'Summarised Dropout paper' })]);
    }));
    renderApp(<Feed />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Database is starting');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Summarised Dropout paper')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps long text inside the row and fills in a missing agent name', async () => {
    const long = `Read ${'https://example.org/a-very-long-path/'.repeat(8)}`;
    serve([action('a1', { agentName: '', status: 'DONE', summary: long })]);
    renderApp(<Feed />);
    const text = await screen.findByText(long);
    expect(text).toHaveAttribute('title', long);
    expect(text.className).toContain('[overflow-wrap:anywhere]');
    expect(text.className).toContain('line-clamp-3');
    expect(screen.getByText('Unknown agent')).toBeInTheDocument();
  });

  it('says the feed is paused while the socket is down, and keeps the rows', async () => {
    serve([action('a1', { status: 'RUNNING', summary: 'Clustering the map' })]);
    renderApp(<Feed />, { live: { state: 'offline', browserOffline: false, lastUpdateAt: Date.now() - 60_000 } });
    expect(await screen.findByText('Clustering the map')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Live updates paused');
  });

  it('shows no banner while live', async () => {
    serve([action('a1', { status: 'DONE', summary: 'Done thing' })]);
    renderApp(<Feed />, { live: { state: 'live', browserOffline: false, lastUpdateAt: null } });
    expect(await screen.findByText('Done thing')).toBeInTheDocument();
    expect(screen.queryByText(/Live updates paused/)).not.toBeInTheDocument();
  });
});
