import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { action, agent, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import { useUiStore } from '../store/uiStore';
import AgentList from './AgentList';

const base = `/api/v1/workspaces/${WID}`;

function serve(status = 200, error?: string) {
  const tasks: unknown[] = [];
  const commands: string[] = [];
  server.use(
    mock.get(`${base}/agents`, () => HttpResponse.json([
      agent('a1', { name: 'Quill', role: 'READER', score: 0.75, taskScores: [{ taskType: 'SUMMARISE', score: 0.8, ratedCount: 4 }] }),
      agent('a2', { name: 'Old Linker', role: 'LINKER', state: 'RETIRED' }),
    ])),
    mock.post(`${base}/tasks`, async ({ request }) => {
      tasks.push(await request.json());
      if (error) return HttpResponse.json({ status, message: error }, { status });
      return HttpResponse.json(action('new', { status: 'QUEUED', taskType: 'CLUSTER' }));
    }),
    mock.post(`${base}/agents/:id/:command`, ({ params }) => {
      commands.push(`${params.id}/${params.command}`);
      return HttpResponse.json(agent(String(params.id), { name: 'Quill', state: 'PAUSED' }));
    }),
  );
  return { tasks, commands };
}

describe('agent list', () => {
  beforeEach(() => {
    useUiStore.getState().reset('graph');
    useUiStore.setState({ panelTab: 'agents' });
  });

  it('shows each agent with its score and the commands that fit its state', async () => {
    serve();
    renderApp(<AgentList />);
    expect(await screen.findByText('Quill')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Quill Summarise score' })).toHaveAttribute('aria-valuenow', '0.8');
    expect(screen.getAllByRole('button', { name: 'Pause' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Restore' })).toHaveLength(1);
  });

  it('pauses an agent', async () => {
    const { commands } = serve();
    renderApp(<AgentList />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(commands).toEqual(['a1/pause']));
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeInTheDocument();
  });

  it('runs a whole-map task without node ids and switches to the feed', async () => {
    const { tasks } = serve();
    renderApp(<AgentList />);
    await userEvent.click(await screen.findByRole('button', { name: 'Run' }));
    await waitFor(() => expect(tasks).toEqual([{ taskType: 'CLUSTER' }]));
    await waitFor(() => expect(useUiStore.getState().panelTab).toBe('feed'));
  });

  it('one node open in the drawer does not narrow a whole-map task', async () => {
    const { tasks } = serve();
    useUiStore.getState().selectNode('n1');
    renderApp(<AgentList />);
    await userEvent.selectOptions(await screen.findByRole('combobox'), 'SUGGEST_LINKS');
    await userEvent.click(screen.getByRole('button', { name: 'Run' }));
    await waitFor(() => expect(tasks).toEqual([{ taskType: 'SUGGEST_LINKS' }]));
  });

  it('several selected nodes narrow a whole-map task to them', async () => {
    const { tasks } = serve();
    useUiStore.getState().setSelection(['n1', 'n2']);
    renderApp(<AgentList />);
    expect(await screen.findByText('Runs on the 2 selected nodes.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Run' }));
    await waitFor(() => expect(tasks).toEqual([{ taskType: 'CLUSTER', nodeIds: ['n1', 'n2'] }]));
  });

  it('summarise needs a node first, then runs on the selection', async () => {
    const { tasks } = serve();
    renderApp(<AgentList />);
    await userEvent.selectOptions(await screen.findByRole('combobox'), 'SUMMARISE');
    expect(screen.getByRole('button', { name: 'Run' })).toBeDisabled();
    expect(screen.getByText('Select one or more nodes on the map first.')).toBeInTheDocument();

    useUiStore.getState().selectNode('n1');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Run' })).toBeEnabled());
    expect(screen.getByText('Runs on the 1 selected node.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Run' }));
    await waitFor(() => expect(tasks).toEqual([{ taskType: 'SUMMARISE', nodeIds: ['n1'] }]));
  });

  it('shows the backend message when the task is refused', async () => {
    serve(409, 'Reader is already summarising this node');
    renderApp(<AgentList />);
    await userEvent.click(await screen.findByRole('button', { name: 'Run' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Reader is already summarising this node');
    expect(useUiStore.getState().panelTab).toBe('agents');
  });

  it('viewers see the agents but cannot start tasks or change agents', async () => {
    serve();
    renderApp(<AgentList />, { role: 'VIEWER' });
    expect(await screen.findByText('Quill')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Run' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
  });

  it('shows a retry when the agents cannot load', async () => {
    serve();
    server.use(mock.get(`${base}/agents`, () => HttpResponse.json({ status: 502, message: 'Bad gateway' }, { status: 502 })));
    renderApp(<AgentList />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server");
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('explains an empty team', async () => {
    serve();
    server.use(mock.get(`${base}/agents`, () => HttpResponse.json([])));
    renderApp(<AgentList />);
    expect(await screen.findByText('No agents yet')).toBeInTheDocument();
  });

  it('labels states in plain words: a running agent is "Working"', async () => {
    serve();
    server.use(mock.get(`${base}/agents`, () => HttpResponse.json([agent('a1', { name: 'Quill', state: 'RUNNING' })])));
    renderApp(<AgentList />);
    expect(await screen.findByText('Working')).toBeInTheDocument();
  });
});
