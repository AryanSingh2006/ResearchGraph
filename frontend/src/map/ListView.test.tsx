import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { useUiStore } from '../store/uiStore';
import { node, tag, topic } from '../test/fixtures';
import { renderApp } from '../test/render';
import ListView, { filterNodes } from './ListView';

const nodes = [
  node('a', { title: 'beta paper', type: 'PAPER', topicId: 't', importance: 1, updatedAt: '2026-12-01T00:00:00Z' }),
  node('b', { title: 'Alpha data', type: 'DATASET', tagIds: ['g'], importance: 4, updatedAt: '2026-12-03T00:00:00Z' }),
  node('c', { title: 'gamma question', type: 'QUESTION', importance: 4, updatedAt: '2026-12-02T00:00:00Z' }),
];
const map = { nodes, edges: [], topics: [topic('t', 'Regularisation')] };

describe('list view', () => {
  beforeEach(() => useUiStore.getState().reset('list'));

  it('filters and sorts', () => {
    const f = { type: '', topicId: '', tagId: '', sort: 'updated' as const };
    expect(filterNodes(nodes, f).map((n) => n.id)).toEqual(['b', 'c', 'a']);
    expect(filterNodes(nodes, { ...f, sort: 'title' }).map((n) => n.id)).toEqual(['b', 'a', 'c']);
    expect(filterNodes(nodes, { ...f, sort: 'importance' }).map((n) => n.id)).toEqual(['b', 'c', 'a']);
    expect(filterNodes(nodes, { ...f, type: 'PAPER' }).map((n) => n.id)).toEqual(['a']);
    expect(filterNodes(nodes, { ...f, topicId: 'none' }).map((n) => n.id)).toEqual(['b', 'c']);
    expect(filterNodes(nodes, { ...f, tagId: 'g' }).map((n) => n.id)).toEqual(['b']);
  });

  it('starts filtered by the tag picked in search, and selects a node on click', async () => {
    useUiStore.getState().setTagFilter('g');
    renderApp(<ListView map={map} tags={[tag('g', 'baseline')]} />);
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    await userEvent.click(within(list).getByText('Alpha data'));
    expect(useUiStore.getState().selectedNodeId).toBe('b');
    await userEvent.selectOptions(screen.getByLabelText('Tag'), '');
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  });

  it('names every filter with a label you can see', () => {
    renderApp(<ListView map={map} tags={[]} />);
    for (const name of ['Type', 'Topic', 'Tag', 'Sort by']) {
      const select = screen.getByRole('combobox', { name });
      expect(select).not.toHaveAttribute('aria-label');
      expect(select.closest('label')).toHaveTextContent(name);
    }
  });
});
