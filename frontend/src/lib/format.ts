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

export function label(enumValue: string): string {
  const text = enumValue.toLowerCase().replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const NODE_COLORS: Record<string, string> = {
  PAGE: '#64748b',
  PAPER: '#2563eb',
  DATASET: '#16a34a',
  CODE: '#9333ea',
  NOTE: '#ca8a04',
  QUESTION: '#db2777',
  RESULT: '#0d9488',
};
