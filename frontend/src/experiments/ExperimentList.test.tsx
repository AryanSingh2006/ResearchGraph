import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ExperimentSummary } from '../api/types';
import { WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import { useUiStore } from '../store/uiStore';
import ExperimentList from './ExperimentList';

const base = `/api/v1/workspaces/${WID}`;

function summary(id: string, over: Partial<ExperimentSummary> = {}): ExperimentSummary {
  return {
    id, title: `Experiment ${id}`, question: null, template: null, sourceNodeId: null, runs: 0, latestStatus: null,
    createdAt: '2026-12-03T10:00:00Z', ...over,
  };
}

function serve(list: ExperimentSummary[]) {
  server.use(
    mock.get(`${base}/experiments`, () => HttpResponse.json(list)),
    mock.get('/api/v1/experiment-templates', () => HttpResponse.json([])),
    mock.get(`${base}/map`, () => HttpResponse.json({ nodes: [], edges: [], topics: [] })),
  );
}

describe('experiment list', () => {
  beforeEach(() => useUiStore.getState().reset('graph'));

  it('lists experiments with their latest status, or planning before the first run', async () => {
    serve([
      summary('x1', { title: 'Dropout sweep', question: 'Does dropout help?', template: 'dropout-two-moons', runs: 3, latestStatus: 'SUCCEEDED' }),
      summary('x2', { title: 'Fresh idea' }),
    ]);
    renderApp(<ExperimentList />);
    expect(await screen.findByText('2 experiments')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Dropout sweep.*Succeeded/ })).toBeInTheDocument();
    expect(screen.getByText(/3 runs · dropout-two-moons/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Fresh idea.*Planning/ })).toBeInTheDocument();
    expect(screen.getByText(/0 runs · Own script/)).toBeInTheDocument();
  });

  it('opens an experiment in the drawer', async () => {
    serve([summary('x1', { title: 'Dropout sweep' })]);
    renderApp(<ExperimentList />);
    expect(await screen.findByText('1 experiment')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Dropout sweep/ }));
    expect(useUiStore.getState().experimentId).toBe('x1');
  });

  it('shows an empty state and opens the create dialog', async () => {
    serve([]);
    renderApp(<ExperimentList />);
    expect(await screen.findByText('No experiments yet')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New experiment' }));
    expect(screen.getByRole('dialog', { name: 'New experiment' })).toBeInTheDocument();
  });

  it('viewers cannot create experiments', async () => {
    serve([summary('x1')]);
    renderApp(<ExperimentList />, { role: 'VIEWER' });
    expect(await screen.findByText('1 experiment')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New experiment' })).not.toBeInTheDocument();
  });

  it('shows a retry instead of an empty list when loading fails', async () => {
    server.use(mock.get(`${base}/experiments`, () => HttpResponse.json({ status: 500, message: 'Query failed' }, { status: 500 })));
    renderApp(<ExperimentList />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Query failed');
    expect(screen.queryByText('No experiments yet')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('clamps a long title and question but keeps the full text in a tooltip', async () => {
    const title = 'Replicating '.repeat(20).trim();
    const question = 'Does it hold? '.repeat(30).trim();
    serve([summary('x1', { title, question })]);
    renderApp(<ExperimentList />);
    const shown = await screen.findByText(title);
    expect(shown).toHaveAttribute('title', title);
    expect(shown.className).toContain('truncate');
    expect(screen.getByText(question).className).toContain('line-clamp-2');
  });
});
