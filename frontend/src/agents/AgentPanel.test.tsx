import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { action, agent, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import { useUiStore } from '../store/uiStore';
import AgentPanel from './AgentPanel';

const base = `/api/v1/workspaces/${WID}`;

function serve() {
  server.use(
    mock.get(`${base}/actions`, () => HttpResponse.json([
      action('a1', { agentName: 'Reader', status: 'DONE', summary: 'Summarised Dropout paper' }),
      action('a2', { summary: 'Runner: run attempt 1' }),
    ])),
    mock.get(`${base}/agents`, () => HttpResponse.json([agent('g1', { name: 'Librarian' })])),
    mock.get(`${base}/experiments`, () => HttpResponse.json([])),
  );
}

function phone() {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: false, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }));
}

describe('agent panel', () => {
  beforeEach(() => {
    useUiStore.getState().reset('graph');
    useUiStore.setState({ panelTab: 'feed' });
  });
  afterEach(() => vi.restoreAllMocks());

  it('starts on the live feed and shows the waiting count on Approvals', async () => {
    serve();
    renderApp(<AgentPanel waiting={2} />);
    expect(screen.getByRole('tab', { name: 'Live feed' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /^Approvals\s*2$/ })).toBeInTheDocument();
    expect(await screen.findByText('Summarised Dropout paper')).toBeInTheDocument();
  });

  it('switches tabs and remembers the choice in the store', async () => {
    serve();
    renderApp(<AgentPanel waiting={1} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Agents' }));
    expect(await screen.findByText('Librarian')).toBeInTheDocument();
    expect(useUiStore.getState().panelTab).toBe('agents');

    await userEvent.click(screen.getByRole('tab', { name: /Approvals/ }));
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Experiments' }));
    expect(await screen.findByText('No experiments yet')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Experiments' })).toHaveAttribute('aria-selected', 'true');
  });

  it('has no experiments tab on a phone and falls back to the feed', async () => {
    phone();
    serve();
    useUiStore.setState({ panelTab: 'experiments' });
    renderApp(<AgentPanel waiting={0} />);
    expect(screen.queryByRole('tab', { name: 'Experiments' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Live feed' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Summarised Dropout paper')).toBeInTheDocument();
  });
});
