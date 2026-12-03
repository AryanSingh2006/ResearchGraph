import { describe, expect, it } from 'vitest';
import { node, topic } from '../test/fixtures';
import { NODE_HEIGHT, NODE_WIDTH, overlapping, placeNodes, topicBoxes, topicNeighbourhood } from './layout';

describe('layout', () => {
  it('finds nodes stacked on the same spot', () => {
    const nodes = [node('a'), node('b'), node('c', { posX: 500, posY: 300 })];
    expect([...overlapping(nodes)].sort()).toEqual(['a', 'b']);
  });

  it('keeps placed nodes and lays out stacked ones per topic, right of the placed ones', () => {
    const nodes = [
      node('placed', { posX: 100, posY: 50 }),
      node('a', { topicId: 't1' }), node('b', { topicId: 't1' }), node('c'),
    ];
    const p = placeNodes(nodes, [topic('t1')]);
    expect(p.get('placed')).toEqual({ x: 100, y: 50 });
    const a = p.get('a')!;
    const b = p.get('b')!;
    const c = p.get('c')!;
    expect(a.x).toBeGreaterThan(100 + NODE_WIDTH);
    expect(b.x).toBe(a.x + NODE_WIDTH + 40);
    expect(a.y).toBe(50);
    expect(c.x).toBeGreaterThan(b.x + NODE_WIDTH);
    expect(new Set([...p.values()].map((v) => `${v.x}:${v.y}`)).size).toBe(4);
  });

  it('draws a topic box around its members', () => {
    const nodes = [node('a', { topicId: 't', posX: 0, posY: 0 }), node('b', { topicId: 't', posX: 300, posY: 200 }), node('x')];
    const positions = new Map(nodes.map((n) => [n.id, { x: n.posX, y: n.posY }]));
    const box = topicBoxes(nodes, positions).get('t')!;
    expect(box.x).toBeLessThan(0);
    expect(box.y).toBeLessThan(0);
    expect(box.x + box.width).toBeGreaterThan(300 + NODE_WIDTH);
    expect(box.y + box.height).toBeGreaterThan(200 + NODE_HEIGHT);
    expect(topicBoxes(nodes, positions).size).toBe(1);
  });

  it('topic view shows members and their direct neighbours only', () => {
    const nodes = [node('a', { topicId: 't' }), node('b'), node('c')];
    const edges = [{ sourceId: 'b', targetId: 'a' }, { sourceId: 'b', targetId: 'c' }];
    expect([...topicNeighbourhood('t', nodes, edges)].sort()).toEqual(['a', 'b']);
  });
});
