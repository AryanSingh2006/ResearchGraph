export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) {
    return '';
  }
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86400)}d ago`;
}

export function formatNumber(value: unknown, digits = 4): string {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return value === null || value === undefined ? '-' : String(value);
  }
  return Number.isInteger(value) ? String(value) : value.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
}

/** "1 node", "4 nodes". */
export function plural(count: number, word: string, many = `${word}s`): string {
  return `${count} ${count === 1 ? word : many}`;
}

/** The name of the shortcut modifier key on this machine: Cmd on Apple devices, Ctrl elsewhere. */
export function modKey(platform = typeof navigator !== 'undefined' ? navigator.platform : ''): string {
  return /Mac|iPhone|iPad/.test(platform) ? 'Cmd' : 'Ctrl';
}

export function label(enumValue: string): string {
  const text = enumValue.toLowerCase().replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Node-type colours as CSS variables (index.css), so they follow the theme. For dots and tiles, not text. */
export const NODE_COLORS: Record<string, string> = {
  PAGE: 'var(--rg-node-page)',
  PAPER: 'var(--rg-node-paper)',
  DATASET: 'var(--rg-node-dataset)',
  CODE: 'var(--rg-node-code)',
  NOTE: 'var(--rg-node-note)',
  QUESTION: 'var(--rg-node-question)',
  RESULT: 'var(--rg-node-result)',
};

/**
 * Colours a topic can take. DESIGN.md has no separate topic palette, so topics reuse the node-type tokens. The API
 * stores a hex value, so each swatch is saved as its dark-theme hex and drawn through the CSS variable, which keeps
 * the light theme correct too.
 */
export const TOPIC_PALETTE: { name: string; value: string; token: string }[] = [
  { name: 'Blue', value: '#5E9CF2', token: 'var(--rg-node-paper)' },
  { name: 'Green', value: '#4CB782', token: 'var(--rg-node-dataset)' },
  { name: 'Orange', value: '#D9894A', token: 'var(--rg-node-code)' },
  { name: 'Yellow', value: '#C9B458', token: 'var(--rg-node-note)' },
  { name: 'Pink', value: '#D46AA8', token: 'var(--rg-node-question)' },
  { name: 'Cyan', value: '#38B8D0', token: 'var(--rg-node-result)' },
  { name: 'Grey', value: '#8B95A7', token: 'var(--rg-node-page)' },
];

export const DEFAULT_TOPIC_COLOUR = TOPIC_PALETTE[0]!.value;

// topics made before the palette moved to the design tokens
const OLD_TOPIC_COLOURS: Record<string, string> = {
  '#0D9488': 'var(--rg-node-result)',
  '#2563EB': 'var(--rg-node-paper)',
  '#7C3AED': 'var(--rg-node-question)',
  '#DB2777': 'var(--rg-node-question)',
  '#EA580C': 'var(--rg-node-code)',
  '#CA8A04': 'var(--rg-node-note)',
  '#16A34A': 'var(--rg-node-dataset)',
  '#64748B': 'var(--rg-node-page)',
};

/** CSS colour for a stored topic colour: a theme variable when it is a palette colour, else the stored value. */
export function topicColour(stored: string | null | undefined): string {
  if (!stored) return 'var(--rg-node-page)';
  const hex = stored.toUpperCase();
  return TOPIC_PALETTE.find((c) => c.value === hex)?.token ?? OLD_TOPIC_COLOURS[hex] ?? stored;
}
