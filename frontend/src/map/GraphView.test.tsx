import { act } from '@testing-library/react';
import { Profiler } from 'react';
import { describe, expect, it } from 'vitest';
import { edge, node } from '../test/fixtures';
import { renderApp } from '../test/render';
import GraphView, { nodeName } from './GraphView';

const map = {
  nodes: [node('a', { title: 'Dropout paper', type: 'PAPER' }), node('b', { title: 'Run 1 result', type: 'RESULT' })],
  edges: [edge('e', 'a', 'b', { type: 'PRODUCED' })],
  topics: [],
};

describe('graph view', () => {
  it('settles after the first render instead of rendering again and again', async () => {
    let commits = 0;
    renderApp(
      <Profiler id="graph" onRender={() => { commits += 1; }}>
        <div style={{ width: 1000, height: 700 }}><GraphView map={map} tags={[]} /></div>
      </Profiler>,
    );
    await act(() => new Promise((r) => setTimeout(r, 100)));
    const settled = commits;
    await act(() => new Promise((r) => setTimeout(r, 200)));
    // a link with its two nodes used to rebuild the edges after every render, a few thousand times a second
    expect(commits - settled).toBe(0);
  });

  it('names nodes by type and title for screen readers, without saying the type twice', () => {
    expect(nodeName('PAPER', 'Dropout paper')).toBe('Paper: Dropout paper');
    expect(nodeName('RESULT', 'Result: Dropout on two-moons (run 1)')).toBe('Result: Dropout on two-moons (run 1)');
  });
});
