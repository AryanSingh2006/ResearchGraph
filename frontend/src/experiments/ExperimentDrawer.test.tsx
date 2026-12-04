import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action, Experiment, MemoryEntry, Suggestion } from '../api/types';
import { action, DROPOUT_SPECS, experiment, run, runDetail, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import { useUiStore } from '../store/uiStore';
import ExperimentDrawer from './ExperimentDrawer';

vi.mock('../live/stomp', () => ({ live: { subscribe: () => () => {}, onStatus: () => () => {} } }));

Element.prototype.scrollTo ??= () => {};

const base = `/api/v1/workspaces/${WID}`;
const template = { name: 'dropout', title: 'Dropout on two moons', description: '', packages: [], params: DROPOUT_SPECS };

function serve(start: Experiment, opts: { actions?: Action[]; memory?: MemoryEntry[]; suggestions?: Suggestion[] } = {}) {
  const posts: { path: string; body: unknown }[] = [];
  let x = start;
  server.use(
    mock.get(`${base}/experiments/x1`, () => HttpResponse.json(x)),
    mock.get('/api/v1/experiment-templates', () => HttpResponse.json([template])),
    mock.get(`${base}/actions`, () => HttpResponse.json(opts.actions ?? [])),
    mock.get(`${base}/memory`, () => HttpResponse.json(opts.memory ?? [])),
    mock.get(`${base}/experiments/x1/suggestions`, () => HttpResponse.json(opts.suggestions ?? [])),
    mock.get(`${base}/experiments`, () => HttpResponse.json([])),
    mock.get(`${base}/runs/:rid`, ({ params }) => {
      const summary = x.runs.find((r) => r.id === params.rid);
      return HttpResponse.json(runDetail(String(params.rid), {
        attempt: summary?.attempt ?? 9, status: summary?.status ?? 'QUEUED', logs: `log of ${params.rid}`,
      }));
    }),
    mock.post(`${base}/experiments/x1/:what`, async ({ request, params }) => {
      posts.push({ path: String(params.what), body: await request.json() });
      x = { ...x, runs: [...x.runs, { ...run('r-new', {}, null, 'QUEUED'), attempt: x.runs.length + 1 }] };
      return HttpResponse.json({ runId: 'r-new', actionId: 'a-new', waitsForApproval: true, params: {} });
    }),
  );
  return posts;
}

function failed(id: string, attempt: number) {
  return { ...run(id, { dropout: 0.5 }, null, 'FAILED'), attempt };
}

describe('experiment drawer', () => {
  beforeEach(() => {
    useUiStore.getState().reset('graph');
    useUiStore.getState().openExperiment('x1');
  });

  it('says the first run is being prepared while there are no runs', async () => {
    serve(experiment('x1', { title: 'Dropout sweep', question: 'Does dropout help?', template: 'dropout' }));
    renderApp(<ExperimentDrawer experimentId="x1" />);
    expect(await screen.findByText('Does dropout help?')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Dropout sweep' })).toBeInTheDocument();
    expect(screen.getByText(/Dropout on two moons · 0 runs/)).toBeInTheDocument();
    expect(screen.getByText(/preparing the first run/)).toBeInTheDocument();
    expect(screen.getByText('The card appears after the first successful run.')).toBeInTheDocument();
  });

  it('shows the run waiting for approval instead of the preparing note', async () => {
    serve(experiment('x1'), {
      actions: [
        action('w1', { payload: { experimentId: 'x1', params: { dropout: 0.3 } } }),
        action('w2', { payload: { experimentId: 'other' } }),
      ],
    });
    renderApp(<ExperimentDrawer experimentId="x1" />);
    expect(await screen.findByText('Waiting for you')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Approve' })).toHaveLength(1);
    expect(screen.queryByText(/preparing the first run/)).not.toBeInTheDocument();
  });

  it('shows the latest run and switches to another one', async () => {
    serve(experiment('x1', { runs: [failed('r1', 1), failed('r2', 2)] }));
    renderApp(<ExperimentDrawer experimentId="x1" />);
    expect(await screen.findByText('log of r2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /#2/ })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: /#1/ }));
    expect(await screen.findByText('log of r1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /#1/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers a new run after a failure and opens it', async () => {
    const posts = serve(experiment('x1', { runs: [failed('r1', 1)] }));
    renderApp(<ExperimentDrawer experimentId="x1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Start a new run' }));
    await waitFor(() => expect(posts).toEqual([{ path: 'runs', body: {} }]));
    expect(await screen.findByRole('button', { name: /#2.*Queued/ })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('Waiting for output…')).toBeInTheDocument();
  });

  it('runs a suggested next experiment as a what-if', async () => {
    const ok = run('r1', { dropout: 0.5, epochs: 400 }, { test_accuracy: 0.9 });
    const posts = serve(experiment('x1', { template: 'dropout', params: { dropout: 0.5, epochs: 400 }, runs: [ok] }), {
      suggestions: [{ kind: 'SWEEP', changes: { dropout: 0.2 }, params: { dropout: 0.2, epochs: 400 }, reason: 'Try less dropout' }],
    });
    renderApp(<ExperimentDrawer experimentId="x1" />);
    const card = (await screen.findByText('Try less dropout')).closest('li')!;
    expect(within(card).getByText('dropout=0.2')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Run it' }));
    await waitFor(() => expect(posts).toEqual([{ path: 'what-if', body: { params: { dropout: 0.2 } } }]));
    expect(await screen.findByRole('button', { name: /#2.*Queued/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('lists memory entries of this experiment only', async () => {
    serve(experiment('x1', { runs: [failed('r1', 1)] }), {
      memory: [
        { id: 'm1', outcome: 'FAILURE', runId: 'r1', fixId: null, nodeId: null, agentId: null, summary: 'sklearn was missing', createdAt: '2026-12-03T10:00:00Z' },
        { id: 'm2', outcome: 'SUCCESS', runId: 'elsewhere', fixId: null, nodeId: null, agentId: null, summary: 'other experiment', createdAt: '2026-12-03T10:00:00Z' },
      ],
    });
    renderApp(<ExperimentDrawer experimentId="x1" />);
    expect(await screen.findByText('sklearn was missing')).toBeInTheDocument();
    expect(screen.queryByText('other experiment')).not.toBeInTheDocument();
  });

  it('viewers cannot start runs', async () => {
    const ok = run('r1', { dropout: 0.5, epochs: 400 }, { test_accuracy: 0.9 });
    serve(experiment('x1', { template: 'dropout', runs: [ok] }), {
      suggestions: [{ kind: 'SWEEP', changes: { dropout: 0.2 }, params: {}, reason: 'Try less dropout' }],
    });
    renderApp(<ExperimentDrawer experimentId="x1" />, { role: 'VIEWER' });
    expect(await screen.findByText('Try less dropout')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Run it' })).not.toBeInTheDocument();
  });

  it('closes through the store', async () => {
    serve(experiment('x1'));
    renderApp(<ExperimentDrawer experimentId="x1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
    expect(useUiStore.getState().experimentId).toBeNull();
  });
});
