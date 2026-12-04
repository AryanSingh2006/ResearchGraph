import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { node, topic, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import { useUiStore } from '../store/uiStore';
import AddNodeDialog from './AddNodeDialog';

const base = `/api/v1/workspaces/${WID}`;

function serve() {
  const bodies: unknown[] = [];
  server.use(
    mock.post(`${base}/nodes`, async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json(node('n9'), { status: 201 });
    }),
    mock.get(`${base}/map`, () => HttpResponse.json({ nodes: [], edges: [], topics: [] })),
  );
  return bodies;
}

describe('add node dialog', () => {
  beforeEach(() => useUiStore.getState().reset('graph'));

  it('sends only the filled fields, trimmed, then opens the new node and closes', async () => {
    const bodies = serve();
    const onClose = vi.fn();
    renderApp(<AddNodeDialog topics={[]} onClose={onClose} />);
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'DATASET');
    await userEvent.type(screen.getByLabelText('Title'), '  Two moons  ');
    await userEvent.type(screen.getByLabelText('Link'), ' ');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(bodies).toEqual([{ type: 'DATASET', title: 'Two moons' }]));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(useUiStore.getState()).toMatchObject({ openNodeId: 'n9', centerOn: { nodeId: 'n9', n: 1 } });
  });

  it('offers the topics when there are any and sends the chosen one', async () => {
    const bodies = serve();
    renderApp(<AddNodeDialog topics={[topic('t1', 'Regularisation')]} onClose={() => {}} />);
    await userEvent.type(screen.getByLabelText('Title'), 'Dropout paper');
    await userEvent.type(screen.getByLabelText('Link'), 'https://example.org/dropout');
    await userEvent.type(screen.getByLabelText('Content or notes'), 'Srivastava et al.');
    await userEvent.selectOptions(screen.getByLabelText('Topic'), 't1');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(bodies).toEqual([{
      type: 'PAPER', title: 'Dropout paper', url: 'https://example.org/dropout', content: 'Srivastava et al.', topicId: 't1',
    }]));
  });

  it('has no topic field without topics', () => {
    renderApp(<AddNodeDialog topics={[]} onClose={() => {}} />);
    expect(screen.queryByLabelText('Topic')).not.toBeInTheDocument();
  });

  it('shows field errors next to the field and keeps the dialog open', async () => {
    server.use(mock.post(`${base}/nodes`, () => HttpResponse.json(
      { status: 400, message: 'Validation failed', details: { url: 'must be a valid URL' } }, { status: 400 })));
    const onClose = vi.fn();
    renderApp(<AddNodeDialog topics={[]} onClose={onClose} />);
    await userEvent.type(screen.getByLabelText('Title'), 'Dropout paper');
    // a well-formed link the server still refuses; a malformed one never leaves the browser
    await userEvent.type(screen.getByLabelText('Link'), 'https://example');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('must be a valid URL')).toBeInTheDocument();
    expect(screen.getByLabelText('Link')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Link')).toHaveAccessibleDescription('must be a valid URL');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows a general error when there are no field details', async () => {
    server.use(mock.post(`${base}/nodes`, () => HttpResponse.json(
      { status: 403, message: 'You can only view this workspace' }, { status: 403 })));
    renderApp(<AddNodeDialog topics={[]} onClose={() => {}} />);
    await userEvent.type(screen.getByLabelText('Title'), 'Dropout paper');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You can only view this workspace');
  });

  it('cancel closes without a request', async () => {
    const bodies = serve();
    const onClose = vi.fn();
    renderApp(<AddNodeDialog topics={[]} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(bodies).toEqual([]);
  });
});
