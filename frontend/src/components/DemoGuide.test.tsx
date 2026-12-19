import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import type { RunSummary } from '../api/types';
import { completeDemoStep, dismissDemoGuide, startDemoGuide } from '../lib/demoGuide';
import { useUiStore } from '../store/uiStore';
import { experiment } from '../test/fixtures';
import { testQueryClient } from '../test/render';
import { server } from '../test/server';
import DemoGuide from './DemoGuide';

const WID = '33333333-3333-3333-3333-333333333333';

function renderGuide(workspaceId = WID) {
  return render(<QueryClientProvider client={testQueryClient()}><DemoGuide workspaceId={workspaceId} /></QueryClientProvider>);
}

/** A stand-in for a control the pointer can aim at; jsdom has no layout, so it gets a fixed box. */
function addTarget(demo: string, attrs: Record<string, string> = {}) {
  const el = document.createElement('div');
  el.dataset.demo = demo;
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  el.getBoundingClientRect = () => ({ top: 100, left: 200, width: 80, height: 30, right: 280, bottom: 130, x: 200, y: 100, toJSON: () => ({}) });
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  act(() => {
    dismissDemoGuide();
    useUiStore.getState().reset('graph');
  });
  document.querySelectorAll('[data-demo]').forEach((el) => el.remove());
  localStorage.clear();
});

describe('DemoGuide', () => {
  it('shows nothing when no demo was started', () => {
    renderGuide();
    expect(screen.queryByRole('region', { name: 'Demo guide' })).not.toBeInTheDocument();
  });

  it('shows nothing on a workspace that is not the demo one', () => {
    act(() => startDemoGuide(WID));
    renderGuide('another');
    expect(screen.queryByRole('region', { name: 'Demo guide' })).not.toBeInTheDocument();
  });

  it('lists five steps that the visitor cannot tick by hand', async () => {
    act(() => startDemoGuide(WID));
    renderGuide();
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('0 of 5')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    await userEvent.click(screen.getByText('Open a node'));
    expect(screen.getByText('0 of 5')).toBeInTheDocument();
  });

  it('shows the hint for the step that is next, and moves on when it is done', () => {
    act(() => startDemoGuide(WID));
    renderGuide();
    expect(screen.getByText('Double-click a node on the map to read what is in it.')).toBeInTheDocument();
    expect(screen.queryByText('Drag from the dot on one node onto another node.')).not.toBeInTheDocument();

    act(() => completeDemoStep('map'));
    expect(screen.getByText('1 of 5')).toBeInTheDocument();
    expect(screen.getByText('Done:', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Drag from the dot on one node onto another node.')).toBeInTheDocument();
  });

  it('ticks "Open a node" when the visitor opens a node on the map', () => {
    act(() => startDemoGuide(WID));
    renderGuide();
    act(() => useUiStore.getState().openNode('n1'));
    expect(screen.getByText('1 of 5')).toBeInTheDocument();
  });

  it('ticks "Read the result" only once the opened experiment has a finished run', async () => {
    let status = 'RUNNING';
    server.use(mock.get(`/api/v1/workspaces/${WID}/experiments/x1`, () =>
      HttpResponse.json(experiment('x1', { runs: [{ id: 'r1', status } as RunSummary] }))));
    act(() => startDemoGuide(WID));
    renderGuide();

    act(() => useUiStore.getState().openExperiment('x1'));
    await waitFor(() => expect(useUiStore.getState().experimentId).toBe('x1'));
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.getByText('0 of 5')).toBeInTheDocument();

    status = 'SUCCEEDED';
    act(() => useUiStore.getState().openExperiment(null));
    act(() => useUiStore.getState().openExperiment('x1'));
    expect(await screen.findByText('1 of 5')).toBeInTheDocument();
  });

  it('points at the control for the next step with a hint box', async () => {
    addTarget('node');
    act(() => startDemoGuide(WID));
    renderGuide();
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent('Step 1 of 5');
    expect(note).toHaveTextContent('Double-click this node to open it.');
  });

  it('follows the visitor: it asks to open Approvals first, then points at the Approve button', async () => {
    addTarget('approvals-tab', { 'aria-selected': 'false' });
    act(() => startDemoGuide(WID));
    act(() => {
      completeDemoStep('map');
      completeDemoStep('link');
    });
    renderGuide();
    expect(await screen.findByRole('note')).toHaveTextContent('Open Approvals.');

    addTarget('approve');
    await waitFor(() => expect(screen.getByRole('note')).toHaveTextContent('Approve it.'), { timeout: 2000 });
  });

  it('has no pointer when the target is not on screen', () => {
    act(() => startDemoGuide(WID));
    renderGuide();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('hides the hint box while the guide is folded', async () => {
    addTarget('node');
    act(() => startDemoGuide(WID));
    renderGuide();
    expect(await screen.findByRole('note')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fold the guide' }));
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open the guide' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
  });

  it('says so when every step is done and stops pointing', () => {
    addTarget('node');
    act(() => startDemoGuide(WID));
    act(() => (['map', 'link', 'approve', 'result', 'share'] as const).forEach(completeDemoStep));
    renderGuide();
    expect(screen.getByText('5 of 5')).toBeInTheDocument();
    expect(screen.getByText(/That is the whole flow/)).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('closes for good', async () => {
    act(() => startDemoGuide(WID));
    renderGuide();
    await userEvent.click(screen.getByRole('button', { name: 'Close the guide' }));
    expect(screen.queryByRole('region', { name: 'Demo guide' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('rg.demoGuide')!).dismissed).toBe(true);
  });

  it('keeps progress across a reload', () => {
    localStorage.setItem('rg.demoGuide', JSON.stringify({ workspaceId: WID, done: ['map', 'link'], dismissed: false }));
    renderGuide();
    expect(screen.getByText('2 of 5')).toBeInTheDocument();
  });

  it('ignores a step that is completed when no demo is running', () => {
    completeDemoStep('map');
    expect(localStorage.getItem('rg.demoGuide')).toBeNull();
  });
});
