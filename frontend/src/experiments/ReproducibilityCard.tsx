import type { Card } from '../api/types';
import { formatNumber, label } from '../lib/format';
import { ShieldCheckIcon } from '../components/icons';
import { Badge, type Tone } from '../components/ui';

const verdictTone: Record<string, Tone> = {
  REPRODUCED: 'success',
  PARTLY_REPRODUCED: 'warning',
  NOT_REPRODUCED: 'danger',
};

export default function ReproducibilityCard({ card }: { card: Card | null }) {
  if (!card || card.status === 'NO_SUCCESSFUL_RUN') {
    return (
      <p className="flex items-center gap-2.5 rounded-xl border border-dashed border-border-strong px-3.5 py-3 text-[13px] text-fg-subtle">
        <ShieldCheckIcon size={16} className="shrink-0" />
        The card appears after the first successful run.
      </p>
    );
  }
  const packages = card.environment?.packages ?? {};
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface text-sm shadow-xs" aria-label="Reproducibility card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-2/60 px-3.5 py-2.5">
        <ShieldCheckIcon size={15} className="text-accent-text" />
        <h3 className="font-semibold text-fg">Reproducibility card</h3>
        {card.verdict && <Badge tone={verdictTone[card.verdict] ?? 'neutral'} dot>{label(card.verdict)}</Badge>}
        {card.status && card.status !== 'COMPARED' && <span className="text-xs text-fg-subtle">{label(card.status)}</span>}
      </div>
      <div className="space-y-3 p-3.5">
        {card.metrics && card.metrics.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-xs tabular-nums">
              <thead className="bg-surface-2 text-left text-[11px] uppercase tracking-[0.05em] text-fg-subtle">
                <tr>
                  <th className="px-2.5 py-2 font-semibold">Metric</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Reported</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Obtained</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Difference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {card.metrics.map((m) => (
                  <tr key={m.metric} className={m.withinTolerance ? 'text-fg' : 'bg-danger-soft/60 text-danger-text'}>
                    <td className="px-2.5 py-1.5 font-mono">{m.metric}</td>
                    <td className="px-2.5 py-1.5 text-right">{formatNumber(m.reported)}</td>
                    <td className="px-2.5 py-1.5 text-right font-medium">{formatNumber(m.obtained)}</td>
                    <td className="px-2.5 py-1.5 text-right">{formatNumber(m.difference)} ({formatNumber(m.relativeDifference * 100, 1)}%)</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {card.obtained && (
          <p className="font-mono text-xs text-fg-muted">
            {Object.entries(card.obtained).map(([k, v]) => `${k}=${formatNumber(v)}`).join(', ')}
          </p>
        )}
        {card.explanation && (
          <p className="rounded-lg border border-border bg-surface-2/60 p-2.5 text-xs leading-relaxed text-fg-muted">
            <span className="font-medium text-fg">Critic: </span>{card.explanation}
            {card.explanationNote && <span className="mt-1 block text-fg-subtle">{card.explanationNote}</span>}
          </p>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs text-fg [&>dd]:min-w-0 [&>dd]:break-words [&>dt]:text-fg-subtle">
          <dt>Parameters</dt>
          <dd>{Object.entries(card.params ?? {}).map(([k, v]) => `${k}=${formatNumber(v)}`).join(', ')}</dd>
          <dt>Seed</dt><dd>{formatNumber(card.seed)}</dd>
          <dt>Python</dt><dd>{card.environment?.python ?? '-'}</dd>
          <dt>Packages</dt>
          <dd>{Object.entries(packages).map(([k, v]) => `${k} ${v}`).join(', ') || '-'}</dd>
          <dt>Runtime</dt><dd>{card.seconds !== undefined ? `${formatNumber(card.seconds, 1)} s` : '-'}</dd>
          <dt>Fixes</dt>
          <dd>{card.fixesUsed?.length ? card.fixesUsed.map((f) => f.description ?? 'fix').join(' -> ') : 'none needed'}</dd>
        </dl>
      </div>
    </section>
  );
}
