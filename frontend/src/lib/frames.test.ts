import { describe, expect, it } from 'vitest';
import { node } from '../test/fixtures';
import { frameBoxes, topicAt, topicBoxes, topicsAfterDrop, type Point } from './layout';

// two topics side by side: t1 holds a and b, t2 holds c; d has no topic
const nodes = [
  node('a', { topicId: 't1', posX: 0, posY: 0 }),
  node('b', { topicId: 't1', posX: 300, posY: 0 }),
  node('c', { topicId: 't2', posX: 1000, posY: 0 }),
  node('d', { posX: 0, posY: 800 }),
];
const at = (over: Record<string, Point> = {}) =>
  new Map<string, Point>(nodes.map((n) => [n.id, over[n.id] ?? { x: n.posX, y: n.posY }]));
const before = at();

describe('topic frames', () => {
  it('a frame keeps its shape while one of its nodes is dragged out', () => {
    const live = frameBoxes(nodes, at({ b: { x: 300, y: 600 } }), new Set(['b']), before);
    expect(live.get('t1')).toEqual(topicBoxes(nodes, before).get('t1'));
  });

  it('a frame moves along when all its nodes are dragged together', () => {
    const live = frameBoxes(nodes, at({ c: { x: 1000, y: 500 } }), new Set(['c']), before);
    expect(live.get('t2')!.y).toBeGreaterThan(400);
  });

  it('picks the smallest frame under a point, or none', () => {
    const frames = topicBoxes(nodes, before);
    expect(topicAt(frames, { x: 1100, y: 40 })).toBe('t2');
    expect(topicAt(frames, { x: 700, y: 900 })).toBeNull();
  });

  it('a node dragged out of its frame leaves the topic', () => {
    const changes = topicsAfterDrop(nodes, at({ b: { x: 300, y: 600 } }), new Set(['b']), before);
    expect([...changes]).toEqual([['b', null]]);
  });

  it('a node dropped inside another frame joins that topic', () => {
    const changes = topicsAfterDrop(nodes, at({ d: { x: 1000, y: 10 } }), new Set(['d']), before);
    expect([...changes]).toEqual([['d', 't2']]);
  });

  it('nothing changes when a node moves inside its own frame, or a whole topic moves', () => {
    expect(topicsAfterDrop(nodes, at({ a: { x: 20, y: 10 } }), new Set(['a']), before).size).toBe(0);
    expect(topicsAfterDrop(nodes, at({ c: { x: 1500, y: 900 } }), new Set(['c']), before).size).toBe(0);
  });
});

describe('automatic layout', () => {
  it('leaves a node dropped close to another one where it is', async () => {
    const { overlapping } = await import('./layout');
    expect(overlapping([node('a', { posX: 0, posY: 0 }), node('b', { posX: 6, posY: 4 })]).size).toBe(0);
  });
});
