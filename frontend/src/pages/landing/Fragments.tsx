import type { ReactNode } from 'react';
import { CopyIcon, ExternalIcon, LinkIcon, StarIcon } from '../../components/icons';
import TypeTile from '../../components/TypeTile';
import { Badge } from '../../components/ui';

/*
 * Small drawn copies of real screens (add dialog, node drawer, experiment card, Fix Library, share dialog). They are
 * HTML, not pictures, so they stay sharp. They are for looking at: nothing in here is a control.
 */

export function Surface({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div aria-hidden="true" className={`overflow-hidden rounded-xl border border-border bg-surface ${className}`}>{children}</div>;
}

const TYPES = [['PAGE', 'Page'], ['PAPER', 'Paper'], ['DATASET', 'Dataset'], ['CODE', 'Code'], ['NOTE', 'Note'], ['QUESTION', 'Question'], ['RESULT', 'Result']];

export function AddNodeFragment() {
  return (
    <Surface className="mx-auto w-full max-w-[460px] bg-surface-2">
      <div className="flex h-12 items-center border-b border-border px-4 text-title-sm text-fg">Add node</div>
      <div className="space-y-4 p-4">
        <div>
          <p className="mb-1.5 text-label text-fg">Type</p>
          <div className="flex flex-wrap gap-1.5">
            {TYPES.map(([id, name]) => (
              <span key={id} className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-label ${id === 'PAPER' ? 'bg-surface-4 text-fg' : 'bg-surface text-fg-subtle'}`}>
                <TypeTile type={id} size={20} />{name}
              </span>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-label text-fg">Link</p>
          <div className="flex h-9 items-center rounded-lg border border-border bg-surface px-3 text-body text-fg">jmlr.org/papers/v15/srivastava14a.html</div>
        </div>
        <div>
          <p className="mb-1.5 text-label text-fg">Title</p>
          <div className="flex h-9 items-center rounded-lg border border-border bg-surface px-3 text-body text-fg">Dropout: A Simple Way to Prevent Neural Networks from Overfitting</div>
        </div>
      </div>
    </Surface>
  );
}

export function NodeDrawerFragment() {
  return (
    <Surface className="mx-auto w-full max-w-[420px]">
      <div className="flex h-14 items-center gap-2 border-b border-border px-4">
        <TypeTile type="PAPER" /><span className="text-label text-fg-muted">Paper</span>
        <span className="ml-auto text-fg-subtle"><ExternalIcon size={16} /></span>
      </div>
      <div className="space-y-4 p-4">
        <p className="text-title-sm text-fg">Dropout: A Simple Way to Prevent Neural Networks from Overfitting</p>
        <div>
          <p className="mb-1 text-label text-fg-subtle">Summary</p>
          <p className="text-body-sm text-fg-muted">Dropout randomly drops units during training so they cannot co-adapt. At test time a single network with scaled-down weights is used.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex h-5 items-center gap-1.5 rounded-xs bg-surface-3 px-1.5 text-caption text-fg-muted"><span className="h-1.5 w-1.5 rounded-full bg-[var(--rg-node-paper)]" />regularisation</span>
          <span className="inline-flex h-5 items-center rounded-xs bg-surface-3 px-1.5 text-caption text-fg-muted">to read</span>
          <span className="ml-auto flex items-center gap-1 text-caption text-fg-subtle"><StarIcon size={12} className="fill-warning text-warning" />Importance 3</span>
        </div>
        <div>
          <p className="mb-1.5 text-label text-fg-subtle">Linked nodes</p>
          <div className="space-y-1">
            {[['QUESTION', 'Does dropout prevent overfitting in small networks?', 'supports'], ['PAPER', 'Batch normalization reduces the need for dropout', 'questioned by']].map(([t, title, rel]) => (
              <div key={title} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2 py-1.5">
                <TypeTile type={t!} size={20} /><span className="min-w-0 flex-1 truncate text-body-sm text-fg">{title}</span><span className="text-micro text-fg-subtle">{rel}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Surface>
  );
}

export function ExperimentFragment() {
  return (
    <Surface className="mx-auto w-full max-w-[460px]">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <p className="text-title-sm text-fg">Dropout on two-moons</p>
        <Badge tone="warning" dot className="ml-auto">Needs approval</Badge>
      </div>
      <div className="space-y-3 p-4">
        <p className="text-body-sm text-fg-muted">Does dropout reduce overfitting on two-moons?</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 rounded-lg bg-code-bg p-3 font-mono text-mono-sm">
          <dt className="text-fg-subtle">template</dt><dd className="text-code-fg">dropout_two_moons</dd>
          <dt className="text-fg-subtle">dropout</dt><dd className="text-code-fg">0.5</dd>
          <dt className="text-fg-subtle">seed</dt><dd className="text-code-fg">0</dd>
        </dl>
        <div className="flex justify-end gap-2">
          <span className="inline-flex h-8 items-center rounded-md px-2.5 text-label text-fg-muted">Reject</span>
          <span className="inline-flex h-8 items-center rounded-md bg-accent px-2.5 text-label text-accent-fg">Approve</span>
        </div>
      </div>
    </Surface>
  );
}

const FIXES = [
  'Install a missing package from the allowlist',
  'Use the built-in float instead of numpy.float, which newer numpy removed',
  'Use half as many data points so the run fits in memory',
  'Train for a quarter of the epochs so the run finishes in time',
];

export function FixLibraryFragment() {
  return (
    <Surface className="mx-auto w-full max-w-[460px]">
      <div className="flex h-12 items-center border-b border-border px-4 text-title-sm text-fg">Fix Library</div>
      <ul>
        {FIXES.map((fix, i) => (
          <li key={fix} className={`flex items-start gap-2.5 px-4 py-3 ${i ? 'border-t border-border' : ''}`}>
            <Badge tone="success" dot className="mt-0.5 shrink-0">Fix</Badge>
            <span className="text-body-sm text-fg-muted">{fix}</span>
          </li>
        ))}
      </ul>
    </Surface>
  );
}

export function ShareFragment() {
  return (
    <Surface className="mx-auto w-full max-w-[460px] bg-surface-2">
      <div className="flex h-12 items-center border-b border-border px-4 text-title-sm text-fg">Share this workspace</div>
      <div className="space-y-3 p-4">
        <div className="flex items-center gap-2">
          <Badge tone="neutral">Read-only link</Badge>
          <span className="text-caption text-fg-subtle">Anyone with the link can read the map, not change it.</span>
        </div>
        <div className="flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-3">
          <LinkIcon size={14} className="text-fg-subtle" />
          <span className="min-w-0 flex-1 truncate font-mono text-mono-sm text-fg-muted">/s/k3f9x0q2m8d1</span>
          <span className="inline-flex items-center gap-1 text-label text-accent-text"><CopyIcon size={14} />Copy</span>
        </div>
        <p className="text-body-sm text-fg-muted">Export the links, notes and relationships as a document from the same menu.</p>
      </div>
    </Surface>
  );
}
