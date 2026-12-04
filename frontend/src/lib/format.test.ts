import { describe, expect, it } from 'vitest';
import { formatNumber, label, modKey, NODE_COLORS, plural, timeAgo, TOPIC_PALETTE, topicColour } from './format';

describe('timeAgo', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');

  it('picks seconds, minutes, hours or days', () => {
    expect(timeAgo('2026-12-04T11:59:30Z', now)).toBe('30s ago');
    expect(timeAgo('2026-12-04T11:55:00Z', now)).toBe('5m ago');
    expect(timeAgo('2026-12-04T09:00:00Z', now)).toBe('3h ago');
    expect(timeAgo('2026-12-01T12:00:00Z', now)).toBe('3d ago');
  });

  it('rounds at the unit edges', () => {
    expect(timeAgo('2026-12-04T11:59:00Z', now)).toBe('1m ago');
    expect(timeAgo('2026-12-04T11:00:00Z', now)).toBe('1h ago');
    expect(timeAgo('2026-12-03T12:00:00Z', now)).toBe('1d ago');
  });

  it('treats a time in the future as just now and a missing time as empty', () => {
    expect(timeAgo('2026-12-04T12:05:00Z', now)).toBe('0s ago');
    expect(timeAgo(null, now)).toBe('');
    expect(timeAgo(undefined, now)).toBe('');
  });
});

describe('formatNumber', () => {
  it('keeps integers and trims trailing zeros of decimals', () => {
    expect(formatNumber(42)).toBe('42');
    expect(formatNumber(0.5)).toBe('0.5');
    expect(formatNumber(0.123456)).toBe('0.1235');
    expect(formatNumber(1.0001, 2)).toBe('1');
    expect(formatNumber(12.34, 1)).toBe('12.3');
  });

  it('shows a dash for nothing and passes other values through', () => {
    expect(formatNumber(null)).toBe('-');
    expect(formatNumber(undefined)).toBe('-');
    expect(formatNumber('n/a')).toBe('n/a');
    expect(formatNumber(true)).toBe('true');
    expect(formatNumber(Number.NaN)).toBe('NaN');
  });
});

describe('label', () => {
  it('turns enum names into sentence case', () => {
    expect(label('WAITING_APPROVAL')).toBe('Waiting approval');
    expect(label('SUMMARISE')).toBe('Summarise');
    expect(label('')).toBe('');
  });
});

describe('NODE_COLORS', () => {
  it('points every node type at a theme variable, so the colour follows light and dark', () => {
    const types = ['PAGE', 'PAPER', 'DATASET', 'CODE', 'NOTE', 'QUESTION', 'RESULT'];
    expect(Object.keys(NODE_COLORS).sort()).toEqual([...types].sort());
    for (const type of types) {
      expect(NODE_COLORS[type]).toBe(`var(--rg-node-${type.toLowerCase()})`);
    }
  });
});

describe('topic colours', () => {
  it('the palette is the node-type tokens, so topics follow the theme', () => {
    expect(TOPIC_PALETTE.map((c) => c.token).sort()).toEqual(Object.values(NODE_COLORS).sort());
    for (const c of TOPIC_PALETTE) {
      expect(c.value).toMatch(/^#[0-9A-F]{6}$/);
      expect(topicColour(c.value)).toBe(c.token);
      expect(topicColour(c.value.toLowerCase())).toBe(c.token);
    }
  });

  it('maps colours saved by the old teal palette onto the tokens', () => {
    expect(topicColour('#0D9488')).toBe('var(--rg-node-result)');
    expect(topicColour('#2563eb')).toBe('var(--rg-node-paper)');
  });

  it('falls back to the neutral token without a colour, and keeps any other saved colour', () => {
    expect(topicColour(null)).toBe('var(--rg-node-page)');
    expect(topicColour(undefined)).toBe('var(--rg-node-page)');
    expect(topicColour('#123456')).toBe('#123456');
  });
});

describe('plural and modKey', () => {
  it('uses the singular only for one', () => {
    expect(plural(1, 'node')).toBe('1 node');
    expect(plural(0, 'node')).toBe('0 nodes');
    expect(plural(4, 'topic')).toBe('4 topics');
  });

  it('names Cmd on Apple devices and Ctrl elsewhere', () => {
    expect(modKey('MacIntel')).toBe('Cmd');
    expect(modKey('iPhone')).toBe('Cmd');
    expect(modKey('Win32')).toBe('Ctrl');
  });
});
