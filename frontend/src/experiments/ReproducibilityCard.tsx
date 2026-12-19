import type { Card } from '../api/types';
import { formatNumber, label } from '../lib/format';
import { AlertIcon, ShieldCheckIcon } from '../components/icons';
import { Badge, type Tone } from '../components/ui';

const verdictTone: Record<string, Tone> = {
  REPRODUCED: 'success',
  PARTLY_REPRODUCED: 'warning',
  NOT_REPRODUCED: 'error',
};

export default function ReproducibilityCard({ card }: { card: Card | null }) {
  if (!card || card.status === 'NO_SUCCESSFUL_RUN') {
    return (
      <p data-demo="repro-wait" className="flex items-center gap-2.5 rounded-xl border border-dashed border-border-strong px-4 py-3 text-body-sm text-fg-subtle">
        <ShieldCheckIcon size={16} className="shrink-0" />
        The card appears after the first successful run.
      </p>
    );
  }
  const packages = card.environment?.packages ?? {};
  return (
    <section className="rounded-xl border border-border bg-surface" aria-label="Reproducibility card" data-demo="repro">
      <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
        <ShieldCheckIcon size={16} className="text-fg-subtle" />
        <h2 className="text-title-sm text-fg">Reproducibility card</h2>
        {card.verdict && <Badge tone={verdictTone[card.verdict] ?? 'neutral'} dot>{label(card.verdict)}</Badge>}
        {card.status && card.status !== 'COMPARED' && <span className="text-caption text-fg-subtle">{label(card.status)}</span>}
      </div>
      <div className="space-y-4 p-4">
        {card.metrics && card.metrics.length > 0 && (
          <>
          {/* phones: one stacked row per metric, so the difference is never behind a sideways scroll */}
          <ul className="-mx-4 -mt-4 divide-y divide-border border-b border-border sm:hidden" aria-label="Metrics">
            {card.metrics.map((m) => (
              <li key={m.metric} className={`px-4 py-2.5 ${m.withinTolerance ? '' : 'text-warning-text'}`}>
                <p className="truncate font-mono text-mono-sm text-fg-muted">{m.metric}</p>
                <p className="mt-0.5 flex items-baseline justify-between gap-3 font-mono text-mono tabular-nums">
                  <span>{formatNumber(m.reported)} <span className="text-fg-subtle">to</span> {formatNumber(m.obtained)}</span>
                  <span className="whitespace-nowrap">
                    {!m.withinTolerance && <AlertIcon size={14} className="mr-1.5 inline align-[-2px]" />}
                    {formatNumber(m.difference)} <span className="text-fg-subtle">({formatNumber(m.relativeDifference * 100, 1)}%)</span>
                  </span>
                </p>
              </li>
            ))}
          </ul>
          <div className="-mx-4 -mt-4 hidden overflow-x-auto sm:block">
            <table className="w-full tabular-nums">
              <thead className="text-left text-caption text-fg-subtle">
                <tr className="h-8 border-b border-border-strong">
                  <th className="px-4 font-normal">Metric</th>
                  <th className="px-3 text-right font-normal">Reported</th>
                  <th className="px-3 text-right font-normal">Obtained</th>
                  <th className="pl-3 pr-4 text-right font-normal">Difference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono text-mono">
                {card.metrics.map((m) => (
                  <tr key={m.metric} className={`h-10 ${m.withinTolerance ? 'text-fg' : 'text-warning-text'}`}>
                    <td className="px-4 text-mono-sm text-fg-muted">{m.metric}</td>
                    <td className="px-3 text-right">{formatNumber(m.reported)}</td>
                    <td className="px-3 text-right">{formatNumber(m.obtained)}</td>
                    <td className="whitespace-nowrap pl-3 pr-4 text-right" title={m.withinTolerance ? undefined : 'Outside tolerance'}>
                      {!m.withinTolerance && <AlertIcon size={14} className="mr-1.5 inline align-[-2px]" />}
                      {formatNumber(m.difference)} <span className="text-fg-subtle">({formatNumber(m.relativeDifference * 100, 1)}%)</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
        {card.obtained && (
          <p className="font-mono text-mono-sm text-fg-muted">
            {Object.entries(card.obtained).map(([k, v]) => `${k}=${formatNumber(v)}`).join(', ')}
          </p>
        )}
        {card.explanation && (
          <div className="max-w-[72ch] text-body-sm text-fg-muted">
            <p><span className="font-medium text-fg">Critic: </span>{card.explanation}</p>
            {card.explanationNote && <p className="mt-1 text-fg-subtle">{card.explanationNote}</p>}
          </div>
        )}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5 border-t border-border pt-4 [&>dd]:min-w-0 [&>dd]:break-words [&>dd]:font-mono [&>dd]:text-mono-sm [&>dd]:text-fg-muted [&>dt]:text-caption [&>dt]:text-fg-subtle">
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
