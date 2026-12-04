import { act, screen } from '@testing-library/react';
import { http as mock, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedMessage, Run } from '../api/types';
import { runDetail, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import RunDetail from './RunDetail';

const socket = vi.hoisted(() => ({ handlers: new Map<string, (m: FeedMessage) => void>() }));

vi.mock('../live/stomp', () => ({
  live: {
    subscribe: (destination: string, handler: (m: FeedMessage) => void) => {
      socket.handlers.set(destination, handler);
      return () => socket.handlers.delete(destination);
    },
    onStatus: () => () => {},
  },
}));

const base = `/api/v1/workspaces/${WID}`;

function serve(run: Run) {
  server.use(mock.get(`${base}/runs/${run.id}`, () => HttpResponse.json(run)));
}

function logLine(line: string): FeedMessage {
  return { type: 'RUN_LOG', workspaceId: WID, data: { stream: 'stdout', line } };
}

// jsdom does not implement scrolling; the log keeps itself scrolled to the end
Element.prototype.scrollTo ??= () => {};

describe('run detail', () => {
  beforeEach(() => socket.handlers.clear());

  it('streams the live log while the run is running', async () => {
    serve(runDetail('r1', { status: 'RUNNING', logs: 'stored log is ignored while live' }));
    renderApp(<RunDetail runId="r1" />);
    expect(await screen.findByText('Live log')).toBeInTheDocument();
    expect(screen.getByLabelText('Run log')).toHaveTextContent('Waiting for output...');

    const handler = socket.handlers.get(`/topic/workspaces/${WID}/runs/r1/log`);
    expect(handler).toBeDefined();
    act(() => {
      handler!(logLine('epoch 1 loss 0.69'));
      handler!(logLine('epoch 2 loss 0.41'));
    });
    expect(screen.getByLabelText('Run log')).toHaveTextContent('epoch 1 loss 0.69 epoch 2 loss 0.41');
  });

  it('a failed run shows the error class, message and stored log, and does not subscribe', async () => {
    serve(runDetail('r1', {
      status: 'FAILED', attempt: 2, errorClass: 'MISSING_PACKAGE', errorMessage: "No module named 'sklearn'",
      logs: 'Traceback (most recent call last)',
    }));
    renderApp(<RunDetail runId="r1" />);
    expect(await screen.findByText('Attempt 2')).toBeInTheDocument();
    expect(screen.getByText('Missing package')).toBeInTheDocument();
    expect(screen.getByText("No module named 'sklearn'")).toBeInTheDocument();
    expect(screen.getByText('Log')).toBeInTheDocument();
    expect(screen.getByLabelText('Run log')).toHaveTextContent('Traceback (most recent call last)');
    expect(socket.handlers.size).toBe(0);
  });

  it('a finished run shows its metrics and the fix that was applied', async () => {
    serve(runDetail('r1', {
      status: 'SUCCEEDED', metrics: { test_accuracy: 0.9512345 }, logs: null,
      fixesUsed: [{ fixId: 'f1', runId: 'r0', description: 'pip install scikit-learn' }],
    }));
    renderApp(<RunDetail runId="r1" />);
    expect(await screen.findByText('0.9512')).toBeInTheDocument();
    expect(screen.getByText('pip install scikit-learn')).toBeInTheDocument();
    expect(screen.getByLabelText('Run log')).toHaveTextContent('No output');
  });

  it('shows the server message when the run cannot load', async () => {
    server.use(mock.get(`${base}/runs/r1`, () => HttpResponse.json({ status: 404, message: 'Run not found' }, { status: 404 })));
    renderApp(<RunDetail runId="r1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Run not found');
  });
});
