import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mock, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { useUiStore } from '../store/uiStore';
import { node, tag, topic, WID } from '../test/fixtures';
import { renderApp } from '../test/render';
import { server } from '../test/server';
import SearchBox from './SearchBox';

describe('search', () => {
  beforeEach(() => {
    useUiStore.getState().reset('graph');
    server.use(mock.get(`/api/v1/workspaces/${WID}/search`, ({ request }) => {
      expect(new URL(request.url).searchParams.get('q')).toBe('drop');
      return HttpResponse.json({
        nodes: [node('n1', { title: 'Dropout paper' })],
        notes: [{ id: 'note', nodeId: 'n2', authorId: null, kind: 'NOTE', body: 'dropout of 0.5 in table 2', quote: null, createdAt: '', updatedAt: '' }],
        tags: [tag('t1', 'dropout')],
        topics: [topic('top', 'Dropout methods')],
      });
    }));
  });

  it('groups results by kind', async () => {
    renderApp(<SearchBox />);
    await userEvent.type(screen.getByLabelText('Search the map'), 'drop');
    expect(await screen.findByText('Dropout paper')).toBeInTheDocument();
    expect(screen.getByText('Nodes')).toBeInTheDocument();
    expect(screen.getByText('Notes')).toBeInTheDocument();
    expect(screen.getByText('Topics')).toBeInTheDocument();
    expect(screen.getByText('Tags')).toBeInTheDocument();
  });

  it('picking a note selects its node and centres the canvas on it', async () => {
    renderApp(<SearchBox />);
    await userEvent.type(screen.getByLabelText('Search the map'), 'drop');
    await userEvent.click(await screen.findByText('dropout of 0.5 in table 2'));
    const ui = useUiStore.getState();
    expect(ui.selectedNodeId).toBe('n2');
    expect(ui.centerOn?.nodeId).toBe('n2');
    expect(screen.queryByText('Dropout paper')).not.toBeInTheDocument();
  });

  it('picking a topic opens the topic view, a tag filters the list', async () => {
    renderApp(<SearchBox />);
    await userEvent.type(screen.getByLabelText('Search the map'), 'drop');
    await userEvent.click(await screen.findByText('Dropout methods'));
    expect(useUiStore.getState()).toMatchObject({ view: 'topic', focusTopicId: 'top' });
    await userEvent.click(screen.getByLabelText('Search the map'));
    await userEvent.click(await screen.findByRole('button', { name: 'dropout' }));
    expect(useUiStore.getState()).toMatchObject({ view: 'list', tagFilter: 't1' });
  });
});
