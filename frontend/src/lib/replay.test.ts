import { describe as group, expect, it } from 'vitest';
import type { Json, MapEventType, MapSnapshot, TimelineActor, TimelineEvent } from '../api/types';
import { node } from '../test/fixtures';
import { describe, namesFrom, replay, touchedNodes } from './replay';

const ME: TimelineActor = { kind: 'USER', id: 'u1', name: 'Ada' };
const LINKER: TimelineActor = { kind: 'AGENT', id: 'ag1', name: 'Linker' };
const empty: MapSnapshot = { nodes: [], edges: [], topics: [] };

let nextId = 1;
function ev(eventType: MapEventType, entityId: string, payload: Json = {}, actor: TimelineActor | null = ME): TimelineEvent {
  return {
    id: nextId++, eventType, entityType: eventType.split('_')[0], entityId, actor, payload,
    createdAt: `2026-12-01T10:00:${String(nextId % 60).padStart(2, '0')}Z`,
  };
}

const created = (id: string, title: string, extra: Json = {}) =>
  ev('NODE_CREATED', id, { type: 'PAPER', title, url: null, topicId: null, ...extra });

group('replay', () => {
  it('starts empty and adds nodes in order', () => {
    const events = [created('a', 'Dropout'), created('b', 'Two moons', { type: 'DATASET', url: 'https://x.org' })];
    expect(replay(events, 0, empty).nodes).toEqual([]);
    expect(replay(events, 1, empty).nodes.map((n) => n.title)).toEqual(['Dropout']);
    const both = replay(events, 2, empty).nodes;
    expect(both.map((n) => n.id)).toEqual(['a', 'b']);
    expect(both[1]).toMatchObject({ type: 'DATASET', url: 'https://x.org', summary: null, importance: 0, posX: 0, posY: 0 });
    expect(replay(events, 99, empty).nodes).toHaveLength(2);
  });

  it('applies only the fields an update changed', () => {
    const events = [
      created('a', 'Dropout'),
      ev('NODE_UPDATED', 'a', { summary: 'Randomly drops units', source: 'agent' }, LINKER),
      ev('NODE_UPDATED', 'a', { title: 'Dropout (2014)' }),
      ev('NODE_UPDATED', 'a', { importance: 4 }),
      ev('NODE_UPDATED', 'a', { summary: null }),
    ];
    expect(replay(events, 2, empty).nodes[0]).toMatchObject({ title: 'Dropout', summary: 'Randomly drops units', importance: 0 });
    expect(replay(events, 4, empty).nodes[0]).toMatchObject({ title: 'Dropout (2014)', summary: 'Randomly drops units', importance: 4 });
    expect(replay(events, 5, empty).nodes[0].summary).toBeNull();
  });

  it('places nodes from move events, else where they are today, else at 0,0', () => {
    const today: MapSnapshot = { ...empty, nodes: [node('a', { posX: 300, posY: 120 })] };
    const events = [created('a', 'Still here'), created('gone', 'Deleted later'), ev('NODE_UPDATED', 'a', { posX: 10, posY: 20 })];
    const early = replay(events, 2, today).nodes;
    expect(early[0]).toMatchObject({ posX: 300, posY: 120 });
    expect(early[1]).toMatchObject({ posX: 0, posY: 0 });
    expect(replay(events, 3, today).nodes[0]).toMatchObject({ posX: 10, posY: 20 });
  });

  it('moves nodes into a topic and out again', () => {
    const events = [
      ev('TOPIC_CREATED', 't', { name: 'Regularisation', color: '#112233' }),
      created('a', 'Dropout'),
      ev('NODE_UPDATED', 'a', { topicId: 't', source: 'agent' }),
      ev('NODE_UPDATED', 'a', { topicId: null }),
      created('b', 'Weight decay', { topicId: 't' }),
    ];
    expect(replay(events, 1, empty).topics).toEqual([expect.objectContaining({ id: 't', name: 'Regularisation', color: '#112233' })]);
    expect(replay(events, 3, empty).nodes[0].topicId).toBe('t');
    expect(replay(events, 4, empty).nodes[0].topicId).toBeNull();
    expect(replay(events, 5, empty).nodes[1].topicId).toBe('t');
  });

  it('renames topics and clears membership when a topic is deleted', () => {
    const events = [
      ev('TOPIC_CREATED', 't', { name: 'Reg' }),
      created('a', 'Dropout', { topicId: 't' }),
      ev('TOPIC_UPDATED', 't', { name: 'Regularisation' }),
      ev('TOPIC_DELETED', 't', { name: 'Regularisation' }),
    ];
    expect(replay(events, 3, empty).topics[0].name).toBe('Regularisation');
    const after = replay(events, 4, empty);
    expect(after.topics).toEqual([]);
    expect(after.nodes[0].topicId).toBeNull();
  });

  it('keeps suggested links apart from accepted ones and drops rejected and deleted links', () => {
    const events = [
      created('a', 'A'), created('b', 'B'), created('c', 'C'),
      ev('EDGE_CREATED', 'e1', { sourceId: 'a', targetId: 'b', type: 'SUPPORTS', status: 'SUGGESTED', reason: 'similar' }, LINKER),
      ev('EDGE_CREATED', 'e2', { sourceId: 'b', targetId: 'c', type: 'USES', label: 'uses' }),
      ev('EDGE_CREATED', 'e3', { sourceId: 'a', targetId: 'c', status: 'SUGGESTED' }, LINKER),
      ev('EDGE_ACCEPTED', 'e1', { sourceId: 'a', targetId: 'b' }),
      ev('EDGE_REJECTED', 'e3', { sourceId: 'a', targetId: 'c' }),
      ev('EDGE_UPDATED', 'e2', { label: 'trains on', whileSuggested: false }),
      ev('EDGE_DELETED', 'e2', { sourceId: 'b', targetId: 'c' }),
    ];
    const suggested = replay(events, 6, empty).edges;
    expect(suggested.map((e) => [e.id, e.status])).toEqual([['e1', 'SUGGESTED'], ['e2', 'ACCEPTED'], ['e3', 'SUGGESTED']]);
    expect(suggested[0]).toMatchObject({ type: 'SUPPORTS', reason: 'similar', createdByAgent: 'ag1' });
    expect(suggested[1]).toMatchObject({ type: 'USES', label: 'uses', createdByAgent: null });
    expect(suggested[2].type).toBe('RELATED');
    expect(replay(events, 7, empty).edges.find((e) => e.id === 'e1')!.status).toBe('ACCEPTED');
    expect(replay(events, 8, empty).edges.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(replay(events, 9, empty).edges.find((e) => e.id === 'e2')!.label).toBe('trains on');
    expect(replay(events, 10, empty).edges.map((e) => e.id)).toEqual(['e1']);
  });

  it('removes a deleted node with its links', () => {
    const events = [
      created('a', 'A'), created('b', 'B'), created('c', 'C'),
      ev('EDGE_CREATED', 'ab', { sourceId: 'a', targetId: 'b' }),
      ev('EDGE_CREATED', 'bc', { sourceId: 'b', targetId: 'c' }),
      ev('EDGE_CREATED', 'ac', { sourceId: 'a', targetId: 'c' }),
      ev('NODE_DELETED', 'b', { title: 'B' }),
      ev('NODE_UPDATED', 'b', { title: 'too late' }),
    ];
    const after = replay(events, 8, empty);
    expect(after.nodes.map((n) => n.id)).toEqual(['a', 'c']);
    expect(after.edges.map((e) => e.id)).toEqual(['ac']);
  });

  it('sets tags and ignores notes and tag events', () => {
    const events = [
      created('a', 'A'),
      ev('TAG_CREATED', 'g', { name: 'must-read' }),
      ev('NODE_TAGS_SET', 'a', { tagIds: ['g'] }),
      ev('NOTE_CREATED', 'n', { nodeId: 'a', kind: 'NOTE' }),
      ev('TAG_DELETED', 'g', { name: 'must-read' }),
    ];
    const after = replay(events, 5, empty);
    expect(after.nodes[0].tagIds).toEqual(['g']);
    expect(after.edges).toEqual([]);
    expect(after.topics).toEqual([]);
  });

  it('skips links to nodes it never saw', () => {
    const events = [created('a', 'A'), ev('EDGE_CREATED', 'e', { sourceId: 'a', targetId: 'older' })];
    expect(replay(events, 2, empty).edges).toEqual([]);
  });
});

group('touchedNodes', () => {
  it('names the node added or changed, or the two ends of a new link', () => {
    expect([...touchedNodes(created('a', 'A'))]).toEqual(['a']);
    expect([...touchedNodes(ev('NODE_UPDATED', 'a', { posX: 1 }))]).toEqual(['a']);
    expect([...touchedNodes(ev('EDGE_CREATED', 'e', { sourceId: 'a', targetId: 'b' }))]).toEqual(['a', 'b']);
    expect(touchedNodes(ev('TOPIC_CREATED', 't', { name: 'x' })).size).toBe(0);
    expect(touchedNodes(undefined).size).toBe(0);
  });
});

group('describe', () => {
  const map: MapSnapshot = {
    nodes: [node('a', { title: 'Dropout' }), node('b', { title: 'Overfitting' })],
    edges: [{ id: 'e', sourceId: 'a', targetId: 'b', type: 'SUPPORTS', label: null, reason: null, status: 'SUGGESTED', createdByAgent: 'ag1', createdAt: '', updatedAt: '' }],
    topics: [{ id: 't', name: 'Regularisation', color: null, createdAt: '' }],
  };
  const names = namesFrom(map, 'u1');
  const say = (e: TimelineEvent) => describe(e, names);

  it('says who did it', () => {
    expect(say(created('x', 'Batch norm'))).toBe('You added the paper Batch norm');
    expect(say(created('x', 'Batch norm', { type: 'DATASET' }))).toBe('You added the dataset Batch norm');
    expect(say({ ...created('x', 'Batch norm'), actor: { kind: 'USER', id: 'u2', name: 'Grace' } })).toBe('Grace added the paper Batch norm');
    expect(say({ ...created('x', 'Batch norm'), actor: null })).toBe('Someone added the paper Batch norm');
    expect(say(created('x', 'Page', { type: 'PAGE', source: 'import' }))).toBe('You imported the page Page');
  });

  it('describes links with their type', () => {
    expect(say(ev('EDGE_CREATED', 'n', { sourceId: 'a', targetId: 'b', type: 'SUPPORTS', status: 'SUGGESTED' }, LINKER)))
      .toBe('Linker suggested a link: Dropout supports Overfitting');
    expect(say(ev('EDGE_CREATED', 'n', { sourceId: 'b', targetId: 'a', type: 'RELATED' })))
      .toBe('You added a link: Overfitting is related to Dropout');
    expect(say(ev('EDGE_ACCEPTED', 'e', { sourceId: 'a', targetId: 'b' }))).toBe('You accepted the link Dropout supports Overfitting');
    expect(say(ev('EDGE_REJECTED', 'e', { sourceId: 'a', targetId: 'b' }))).toBe('You rejected the suggested link Dropout supports Overfitting');
    expect(say(ev('EDGE_DELETED', 'e', { sourceId: 'a', targetId: 'b' }))).toBe('You removed the link Dropout supports Overfitting');
  });

  it('describes node changes', () => {
    expect(say(ev('NODE_UPDATED', 'a', { topicId: 't', source: 'agent' }, { kind: 'AGENT', id: 'l', name: 'Librarian' })))
      .toBe('Librarian moved Dropout into Regularisation');
    expect(say(ev('NODE_UPDATED', 'a', { posX: 1, posY: 2, topicId: null }))).toBe('You took Dropout out of its topic');
    expect(say(ev('NODE_UPDATED', 'a', { summary: 'text' }, { kind: 'AGENT', id: 'r', name: 'Reader' }))).toBe('Reader summarised Dropout');
    expect(say(ev('NODE_UPDATED', 'a', { title: 'Dropout (2014)' }))).toBe('You renamed Dropout to Dropout (2014)');
    expect(say(ev('NODE_UPDATED', 'a', { importance: 5 }))).toBe('You set the importance of Dropout to 5');
    expect(say(ev('NODE_UPDATED', 'a', { posX: 1, posY: 2 }))).toBe('You moved Dropout');
    expect(say(ev('NODE_UPDATED', 'a', { contentChanged: true }))).toBe('You edited Dropout');
    expect(say(ev('NODE_DELETED', 'gone', { title: 'Old paper' }))).toBe('You deleted Old paper');
    expect(say(ev('NODE_TAGS_SET', 'a', { tagIds: [] }))).toBe('You changed the tags of Dropout');
  });

  it('describes topics, tags and notes', () => {
    expect(say(ev('TOPIC_CREATED', 'x', { name: 'Data', source: 'agent' }, { kind: 'AGENT', id: 'l', name: 'Librarian' })))
      .toBe('Librarian created the topic Data');
    expect(say(ev('TOPIC_UPDATED', 't', { name: 'Reg' }))).toBe('You renamed the topic Regularisation to Reg');
    expect(say(ev('TOPIC_UPDATED', 't', { color: '#000000' }))).toBe('You changed the colour of Regularisation');
    expect(say(ev('TOPIC_DELETED', 't', { name: 'Regularisation' }))).toBe('You deleted the topic Regularisation');
    expect(say(ev('TAG_CREATED', 'g', { name: 'must-read' }))).toBe('You created the tag must-read');
    expect(say(ev('NOTE_CREATED', 'n', { nodeId: 'a', kind: 'HIGHLIGHT' }))).toBe('You added a highlight to Dropout');
    expect(say(ev('NOTE_DELETED', 'n', { nodeId: 'b' }))).toBe('You deleted a note on Overfitting');
  });
});
