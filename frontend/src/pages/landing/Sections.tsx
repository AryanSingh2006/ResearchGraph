import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AlertIcon, CheckIcon, HistoryIcon } from '../../components/icons';
import { Badge, Button, Tabs } from '../../components/ui';
import { motionAllowed } from '../../lib/motion';
import {
  AddNodeFragment, ExperimentFragment, FixLibraryFragment, NodeDrawerFragment, ShareFragment, Surface,
} from './Fragments';
import { useSeen } from './hooks';
import ProductMap, { REPLAY_STEPS } from './ProductMap';

export const wrap = 'mx-auto w-full max-w-[1120px] px-5 sm:px-6';
export const sectionClass = 'border-t border-border py-16 sm:py-24';
export const h2Class = 'text-balance text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] text-fg sm:text-[40px]';
export const leadClass = 'mt-4 max-w-[52ch] text-[16px] leading-[1.55] text-fg-muted sm:text-[18px]';

export function Section({ id, heading, lead, children, label }: { id?: string; heading: string; lead?: string; children: ReactNode; label?: string }) {
  return (
    <section id={id} aria-labelledby={`${id ?? label}-h`} className={`${sectionClass} scroll-mt-14`}>
      <div className={wrap}>
        <h2 id={`${id ?? label}-h`} className={h2Class}>{heading}</h2>
        {lead && <p className={leadClass}>{lead}</p>}
        {children}
      </div>
    </section>
  );
}

// ---- the two gaps

export function Gaps() {
  return (
    <Section id="why" heading="Two things slow research down" lead="Both are about what happens around the question, not the question itself.">
      <div className="mt-12 grid gap-10 md:grid-cols-2 md:gap-16">
        <div className="min-w-0">
          <h3 className="text-title text-fg">Tabs do not show how ideas connect</h3>
          <p className="mt-2 max-w-[46ch] text-body text-fg-muted">
            Papers, datasets, notebooks and notes live in different places. A month later nobody remembers why a page
            was opened or what was already tried.
          </p>
          <Surface className="mt-6 lp-lift">
            {[['Dropout: A Simple Way to Prevent Overfitting', 'browser tab'], ['moons_v2_final.csv', 'downloads'], ['train.py', 'a folder'], ['notes-final-2.txt', 'desktop']].map(([name, where], i) => (
              <div key={name} className={`flex items-center gap-3 px-4 py-3 text-body-sm ${i ? 'border-t border-border' : ''}`}>
                <span className="min-w-0 flex-1 truncate text-fg">{name}</span><span className="text-caption text-fg-subtle">{where}</span>
              </div>
            ))}
          </Surface>
        </div>
        <div className="min-w-0">
          <h3 className="text-title text-fg">Setup takes more time than the question</h3>
          <p className="mt-2 max-w-[46ch] text-body text-fg-muted">
            Missing packages, wrong versions and runs that fail leave nothing behind, so the next run hits the same error.
          </p>
          <Surface className="mt-6 bg-code-bg p-4 lp-lift">
            <pre className="whitespace-pre-wrap font-mono text-mono-sm text-code-fg">{`$ python train.py
ModuleNotFoundError: No module named 'sklearn'
$ pip install sklearn
ERROR: package 'sklearn' is deprecated
$ python train.py --epochs 300
Killed (out of memory)`}</pre>
          </Surface>
        </div>
      </div>
    </Section>
  );
}

// ---- the research loop

const LOOP = [
  { id: 'collect', label: 'Collect', title: 'Put everything on one canvas', text: 'Add a paper, page, dataset, code, note or question, or send open tabs from the browser extension. Each one becomes a node with its link and metadata.', view: <AddNodeFragment /> },
  { id: 'organise', label: 'Organise', title: 'Sources sort themselves into topics', text: 'Agents group related sources and suggest links between them. A dashed link is only a suggestion until you accept or reject it.', view: <ProductMap minScale={0.5} /> },
  { id: 'understand', label: 'Understand', title: 'Open a node, read the summary', text: 'The drawer holds the summary, your notes and highlights, tags and every linked node, next to the map.', view: <NodeDrawerFragment /> },
  { id: 'experiment', label: 'Experiment', title: 'Turn a paper into a runnable experiment', text: 'Pick a template, set the parameters and queue it. It waits for your approval, then runs on the local runner with a time limit.', view: <ExperimentFragment /> },
  { id: 'learn', label: 'Learn', title: 'Failures are saved with their fixes', text: 'When a run fails the error is classified and a fix from the playbook is proposed. Every fix is stored in the Fix Library and reused in later workspaces.', view: <FixLibraryFragment /> },
  { id: 'share', label: 'Share', title: 'Send a read-only link or export it', text: 'Share the map as a page nobody can edit, or export links, notes and relationships as a document.', view: <ShareFragment /> },
] as const;

export function Loop() {
  const [id, setId] = useState<(typeof LOOP)[number]['id']>('collect');
  const current = LOOP.find((s) => s.id === id)!;
  return (
    <Section id="loop" heading="From the first paper to a shared result" lead="Six steps, one workspace. Pick a step to see its screen.">
      <div className="mt-10 overflow-x-auto pb-1">
        <Tabs variant="segmented" label="Research steps" value={id} onChange={setId} items={LOOP.map((s) => ({ id: s.id, label: s.label }))} />
      </div>
      <div role="tabpanel" aria-label={current.label} className="mt-4 grid gap-8 rounded-2xl border border-border bg-surface-2 p-5 sm:p-8 lg:grid-cols-[minmax(0,320px)_1fr] lg:items-center lg:gap-12">
        <div key={`${id}-t`} className="animate-fade-in">
          <h3 className="text-title text-fg">{current.title}</h3>
          <p className="mt-3 text-body text-fg-muted">{current.text}</p>
        </div>
        <div key={`${id}-v`} className="min-w-0 animate-fade-in lg:min-h-[340px] lg:flex lg:items-center">
          <div className="w-full">{current.view}</div>
        </div>
      </div>
    </Section>
  );
}

// ---- agents and approval

type Approval = 'waiting' | 'running' | 'done';

export function Agents() {
  const [state, setState] = useState<Approval>('waiting');
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const approve = () => {
    setState('running');
    timer.current = window.setTimeout(() => setState('done'), 1100);
  };
  return (
    <Section id="agents" heading="Agents work, you decide" lead="Every action shows who, what and why. Anything with side effects waits in Approvals until you say yes.">
      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
        <ul className="space-y-5 text-body text-fg-muted">
          <li><span className="font-medium text-fg">Linker</span> suggests a link, and you accept or reject it.</li>
          <li><span className="font-medium text-fg">Runner</span> asks before it runs your code, and tells you what will happen.</li>
          <li><span className="font-medium text-fg">Critic</span> compares your result with the paper and explains the gap.</li>
          <li>Agents are rated on the value of their results. Weak ones are retired, and specialists are added for task types that keep coming back.</li>
        </ul>
        <div className="rounded-xl border border-border bg-surface">
          <p className="border-b border-border px-4 py-3 text-caption text-fg-subtle">Try it: this is a small copy of the Approvals tab.</p>
          <div className="flex items-start gap-3 px-4 py-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-4 text-micro text-fg-muted">R</span>
            <div className="min-w-0 flex-1">
              <p className="text-label text-fg">Runner</p>
              <p className="text-body-sm text-fg-muted">Train the two-moons baseline with dropout 0.5.</p>
              <p className="mt-1 text-caption text-fg-subtle">Runs your script on this machine, time limit 120 s.</p>
            </div>
            {state === 'waiting' && <Badge tone="warning" dot>Needs approval</Badge>}
            {state === 'running' && <Badge tone="running" dot className="[&>span]:animate-status-pulse">Running</Badge>}
            {state === 'done' && <Badge tone="success" dot>Done</Badge>}
          </div>
          <div className="flex min-h-12 items-center justify-end gap-2 border-t border-border px-4 py-2">
            {state === 'done' ? (
              <>
                <span className="mr-auto flex items-center gap-1.5 text-body-sm text-success-text"><CheckIcon size={14} />Approved by you</span>
                <Button variant="ghost" size="sm" onClick={() => setState('waiting')}>Reset</Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" disabled={state === 'running'}>Reject</Button>
                <Button size="sm" onClick={approve} loading={state === 'running'}>Approve</Button>
              </>
            )}
          </div>
          <p className="sr-only" role="status">{state === 'waiting' ? 'Status: waiting for your approval' : state === 'running' ? 'Status: the run has started' : 'Status: the run is done'}</p>
        </div>
      </div>
    </Section>
  );
}

// ---- experiments: a failure, a fix, a retry

const LOG: { text: string; tone: 'error' | 'ok' | 'plain' }[] = [
  { text: 'run 1  python train.py', tone: 'plain' },
  { text: "ModuleNotFoundError: No module named 'sklearn'", tone: 'error' },
  { text: 'classified as a missing package', tone: 'plain' },
  { text: 'fix from the playbook: install scikit-learn from the allowlist', tone: 'ok' },
  { text: 'run 2  python train.py', tone: 'plain' },
  { text: 'finished: metrics recorded', tone: 'ok' },
];

export function Experiments() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const animated = motionAllowed();
  const [shown, setShown] = useState(animated ? 0 : LOG.length);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!animated || !seen) return;
    setShown(0);
    const timers = LOG.map((_, i) => window.setTimeout(() => setShown(i + 1), 500 + i * 650));
    return () => timers.forEach(window.clearTimeout);
  }, [animated, seen, round]);

  return (
    <Section id="experiments" heading="Experiments that explain themselves" lead="A failed run is a result too. It is recorded with its error and its fix, and compared with what the paper reported.">
      <div ref={ref} className="mt-10 grid gap-5 lg:grid-cols-2">
        <Surface className="bg-code-bg">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-caption text-fg-subtle">Example run log</span>
            {animated && (
              <button type="button" onClick={() => setRound((r) => r + 1)} aria-hidden="false"
                className="rounded-md px-1.5 py-0.5 text-caption text-accent-text hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent">
                Replay
              </button>
            )}
          </div>
          <ul className="min-h-[196px] space-y-1.5 p-4 font-mono text-mono-sm">
            {LOG.slice(0, shown).map((line, i) => (
              <li key={`${round}-${i}`} className={`animate-arrive flex items-start gap-2 ${line.tone === 'error' ? 'text-error-text' : line.tone === 'ok' ? 'text-success-text' : 'text-code-fg'}`}>
                {line.tone === 'error' && <AlertIcon size={14} className="mt-0.5 shrink-0" />}
                {line.tone === 'ok' && <CheckIcon size={14} className="mt-0.5 shrink-0" />}
                <span className="min-w-0 break-words">{line.text}</span>
              </li>
            ))}
          </ul>
        </Surface>

        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-title-sm text-fg">Reproducibility card</p>
          <table className="mt-3 w-full text-body-sm">
            <caption className="sr-only">Reported against obtained metrics for the Dropout sample</caption>
            <thead>
              <tr className="border-b border-border-strong text-caption text-fg-subtle">
                <th scope="col" className="h-8 text-left font-normal">Metric</th>
                <th scope="col" className="text-right font-normal">Reported</th>
                <th scope="col" className="text-right font-normal">Obtained</th>
                <th scope="col" className="text-right font-normal">Gap</th>
              </tr>
            </thead>
            <tbody className="font-mono text-mono tabular-nums">
              {[['Test accuracy', '0.8281'], ['Generalisation gap', '0.1469'], ['Test loss', '1.0347']].map(([name, value]) => (
                <tr key={name} className="border-b border-border">
                  <th scope="row" className="h-10 text-left font-sans font-normal text-fg">{name}</th>
                  <td className="text-right text-fg">{value}</td>
                  <td className="text-right text-fg-subtle">-</td>
                  <td className="text-right text-fg-subtle">-</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-body-sm text-fg-muted">
            The reported values are from the Dropout sample. Approve its run in the demo to fill in the obtained column
            and see the gap explained.
          </p>
        </div>
      </div>
    </Section>
  );
}

// ---- runs on a laptop

export function Offline() {
  return (
    <Section id="offline" heading="Built to run on your laptop" lead="No GPU and no paid service. A local model and a local runner do the work, so it also works offline.">
      <dl className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
        {[['Model', 'Ollama, local, on the CPU'], ['Runner', 'Python 3.11 with a time limit per run'], ['Database', 'PostgreSQL 16 with pgvector'], ['Memory', '8 GB is enough']].map(([k, v]) => (
          <div key={k} className="bg-surface p-5">
            <dt className="text-label text-fg-subtle">{k}</dt>
            <dd className="mt-1.5 font-mono text-mono text-fg">{v}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

// ---- replay

export function Replay() {
  const [step, setStep] = useState(REPLAY_STEPS.length - 1);
  return (
    <Section id="replay" heading="Every change is an event" lead="Drag the slider to watch the map grow. Share a read-only link, export a document, or approve an action from your phone or Telegram.">
      <div className="mt-10 overflow-hidden rounded-2xl border border-border bg-bg">
        <div className="border-b border-border bg-surface p-3 sm:px-5">
          <div className="flex items-center gap-3">
            <HistoryIcon size={16} className="shrink-0 text-fg-subtle" />
            <input type="range" min={0} max={REPLAY_STEPS.length - 1} value={step} onChange={(e) => setStep(Number(e.target.value))}
              aria-label="Replay position" aria-valuetext={`Step ${step + 1} of ${REPLAY_STEPS.length}: ${REPLAY_STEPS[step]!.text}`}
              className="h-11 flex-1 cursor-pointer accent-[var(--rg-accent)]" />
            <span className="font-mono text-mono-sm tabular-nums text-fg-subtle">{step + 1} / {REPLAY_STEPS.length}</span>
          </div>
          <p className="mt-0.5 min-h-5 pl-7 text-body-sm text-fg-muted" aria-live="polite">{REPLAY_STEPS[step]!.text}</p>
        </div>
        <div className="p-4 sm:p-6"><ProductMap step={step} minScale={0.5} /></div>
      </div>
    </Section>
  );
}
