import type { Card, Json, RunSummary } from '../api/types';

export interface MetricPair {
  metric: string;
  reported: number;
  obtained: number;
}

export function reportedVsObtained(card: Card | null | undefined): MetricPair[] {
  return (card?.metrics ?? []).map((m) => ({ metric: m.metric, reported: m.reported, obtained: m.obtained }));
}

const succeeded = (runs: RunSummary[]) => runs.filter((r) => r.status === 'SUCCEEDED' && r.metrics);

/** Numeric metrics any successful run reported, sizes and timings left out. */
export function metricNames(runs: RunSummary[]): string[] {
  const names = new Set<string>();
  for (const r of succeeded(runs)) {
    Object.entries(r.metrics ?? {}).forEach(([k, v]) => typeof v === 'number' && names.add(k));
  }
  return [...names].filter((n) => !/(_size|seconds)$/.test(n)).sort();
}

/** Parameters that differ between successful runs: the ones worth putting on the x axis. */
export function varyingParams(runs: RunSummary[]): string[] {
  const values = new Map<string, Set<string>>();
  for (const r of succeeded(runs)) {
    Object.entries(r.params ?? {}).forEach(([k, v]) => {
      if (typeof v === 'number') {
        values.set(k, (values.get(k) ?? new Set()).add(String(v)));
      }
    });
  }
  return [...values].filter(([, set]) => set.size > 1).map(([k]) => k).sort();
}

export interface Point {
  x: number;
  y: number;
  run: string;
}

/** One point per successful run: the chosen parameter (or the run number) against the metric. */
export function metricAcrossRuns(runs: RunSummary[], metric: string, param: string | null): Point[] {
  return succeeded(runs)
    .map((r, i) => {
      const y = r.metrics?.[metric];
      const x = param ? (r.params as Json)[param] : i + 1;
      return typeof y === 'number' && typeof x === 'number' ? { x, y, run: `run ${i + 1}` } : null;
    })
    .filter((p): p is Point => p !== null)
    .sort((a, b) => a.x - b.x);
}
