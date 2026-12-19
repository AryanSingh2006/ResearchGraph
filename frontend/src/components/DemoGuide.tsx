import { useEffect, useState } from 'react';
import { useExperiment } from '../api/experiments';
import { completeDemoStep, DEMO_STEPS, type DemoStepId, dismissDemoGuide, useDemoGuide } from '../lib/demoGuide';
import { useUiStore } from '../store/uiStore';
import { CheckIcon, ChevronDownIcon, CloseIcon } from './icons';
import { IconButton } from './ui';

/** Where the pointer can land for a step; the first selector that is on screen wins, so it follows the visitor. */
interface Target {
  selector: string;
  text: string;
}

const TARGETS: Record<DemoStepId, Target[]> = {
  map: [
    { selector: '[data-demo="node"]', text: 'Double-click this node to open it.' },
  ],
  link: [
    { selector: '[data-demo="node"] .react-flow__handle-right', text: 'Drag from this dot onto another node to link them.' },
    { selector: '[data-demo="node"]', text: 'Drag from a dot on the edge of a node onto another node.' },
  ],
  approve: [
    { selector: '[data-demo="approve"]', text: 'Approve it. The agent starts only after you do.' },
    { selector: '[data-demo="approvals-tab"][aria-selected="false"]', text: 'Open Approvals. An agent is asking for your go-ahead.' },
    { selector: '[data-demo="agents-toggle"][aria-pressed="false"]', text: 'Open the agents panel.' },
    { selector: '[data-demo="approvals-tab"]', text: 'Nothing is waiting yet. The planner asks here in a few seconds.' },
  ],
  result: [
    { selector: '[data-demo="repro"]', text: 'Compare the reported numbers with the ones this run obtained.' },
    { selector: '[data-demo="repro-wait"]', text: 'The run is still going. The result lands here when it finishes.' },
    { selector: '[data-demo="experiment-row"]', text: 'Open the experiment to see its result.' },
    { selector: '[data-demo="experiments-tab"][aria-selected="false"]', text: 'Open Experiments.' },
    { selector: '[data-demo="agents-toggle"][aria-pressed="false"]', text: 'Open the agents panel.' },
  ],
  share: [
    { selector: '[data-demo="create-link"]', text: 'Create a link anyone can open without an account.' },
    { selector: '[data-demo="share-item"]', text: 'Choose Share.' },
    { selector: '[data-demo="more"]', text: 'Open More.' },
  ],
};

interface Spot {
  rect: { top: number; left: number; width: number; height: number };
  text: string;
}

function findSpot(step: DemoStepId): Spot | null {
  for (const t of TARGETS[step]) {
    const el = document.querySelector(t.selector);
    const r = el?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) {
      return { rect: { top: r.top, left: r.left, width: r.width, height: r.height }, text: t.text };
    }
  }
  return null;
}

const same = (a: Spot | null, b: Spot | null) => a === b || (!!a && !!b && a.text === b.text
  && a.rect.top === b.rect.top && a.rect.left === b.rect.left && a.rect.width === b.rect.width && a.rect.height === b.rect.height);

/** Re-reads the target a few times a second: the map pans, menus open and panels slide, and none of that is an event here. */
function useSpot(step: DemoStepId | null): Spot | null {
  const [spot, setSpot] = useState<Spot | null>(null);
  useEffect(() => {
    if (!step) {
      setSpot(null);
      return;
    }
    const read = () => setSpot((prev) => {
      const next = findSpot(step);
      return same(prev, next) ? prev : next;
    });
    read();
    const timer = window.setInterval(read, 250);
    window.addEventListener('resize', read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', read);
    };
  }, [step]);
  return spot;
}

/** Ticks the two steps that are about looking at something, so they need no button of their own. */
function useWatchedSteps(workspaceId: string, active: boolean) {
  const openNodeId = useUiStore((s) => s.openNodeId);
  const experimentId = useUiStore((s) => s.experimentId);
  const experiment = useExperiment(workspaceId, active ? experimentId : null);
  const finished = !!experiment.data?.runs.some((r) => r.status === 'SUCCEEDED');
  useEffect(() => {
    if (active && openNodeId) completeDemoStep('map');
  }, [active, openNodeId]);
  useEffect(() => {
    if (active && experimentId && finished) completeDemoStep('result');
  }, [active, experimentId, finished]);
}

const BOX_WIDTH = 248;

function Pointer({ spot, step, index }: { spot: Spot; step: string; index: number }) {
  const { rect } = spot;
  const pad = 5;
  const centre = rect.left + rect.width / 2;
  const left = Math.min(Math.max(centre - BOX_WIDTH / 2, 12), window.innerWidth - BOX_WIDTH - 12);
  const below = rect.top + rect.height + 140 < window.innerHeight;
  const arrow = Math.min(Math.max(centre - left - 5, 16), BOX_WIDTH - 26);
  return (
    <>
      <span aria-hidden="true" className="pointer-events-none fixed z-[60] rounded-lg border-2 border-accent animate-status-pulse"
        style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      <div role="note" aria-label={`Hint for ${step}`}
        className="fixed z-[60] rounded-lg border border-accent bg-elevated px-3 py-2.5 shadow-float animate-pop-in"
        style={{
          width: BOX_WIDTH,
          left,
          ...(below ? { top: rect.top + rect.height + pad + 10 } : { bottom: window.innerHeight - rect.top + pad + 10 }),
        }}>
        <span aria-hidden="true"
          className={`absolute h-2.5 w-2.5 rotate-45 border-accent bg-elevated ${below ? '-top-[6px] border-l border-t' : '-bottom-[6px] border-b border-r'}`}
          style={{ left: arrow }} />
        <p className="text-caption text-accent-text">Step {index + 1} of {DEMO_STEPS.length}</p>
        <p className="mt-0.5 text-body-sm text-fg">{spot.text}</p>
      </div>
    </>
  );
}

/**
 * Checklist for the one-click demo workspace. The steps tick themselves when the visitor really does them, and a hint
 * box with an arrow points at the control for the next one. Sits above the zoom controls on the left of the canvas and
 * can be folded or closed; folding it also hides the hints.
 */
export default function DemoGuide({ workspaceId }: { workspaceId: string }) {
  const guide = useDemoGuide(workspaceId);
  const [open, setOpen] = useState(true);
  useWatchedSteps(workspaceId, !!guide);
  const current = guide ? DEMO_STEPS.find((s) => !guide.done.includes(s.id)) ?? null : null;
  const spot = useSpot(open && current ? current.id : null);
  if (!guide) return null;
  const count = guide.done.length;
  const finished = count === DEMO_STEPS.length;

  return (
    <>
      <section aria-label="Demo guide"
        className="fixed bottom-20 left-4 z-30 w-[300px] rounded-xl bg-elevated shadow-float animate-pop-in">
        <header className="flex h-11 items-center gap-2 pl-3.5 pr-1.5">
          <h2 className="text-label text-fg">Try the whole flow</h2>
          <span className="font-mono text-mono-sm tabular-nums text-fg-subtle">{count} of {DEMO_STEPS.length}</span>
          <span className="flex-1" />
          <IconButton size="sm" aria-label={open ? 'Fold the guide' : 'Open the guide'} aria-expanded={open}
            onClick={() => setOpen(!open)}>
            <ChevronDownIcon size={14} className={`transition-transform duration-150 ${open ? '' : 'rotate-180'}`} />
          </IconButton>
          <IconButton size="sm" aria-label="Close the guide" onClick={dismissDemoGuide}><CloseIcon size={14} /></IconButton>
        </header>
        {open && (
          <>
            <ol className="border-t border-border p-1.5">
              {DEMO_STEPS.map((step) => {
                const done = guide.done.includes(step.id);
                const now = step.id === current?.id;
                return (
                  <li key={step.id} aria-current={now ? 'step' : undefined}
                    className={`flex items-start gap-2.5 rounded-lg px-2 py-1.5 ${now ? 'bg-surface-3' : ''}`}>
                    <span aria-hidden="true"
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${done ? 'border-accent bg-accent text-accent-fg' : now ? 'border-accent' : 'border-border-strong'}`}>
                      {done && <CheckIcon size={10} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0">
                      <span className="sr-only">{done ? 'Done: ' : 'To do: '}</span>
                      <span className={`block text-body-sm ${done ? 'text-fg-subtle line-through' : 'text-fg'}`}>{step.title}</span>
                      {now && <span className="mt-0.5 block text-caption text-fg-subtle">{step.hint}</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
            {finished && (
              <p className="border-t border-border px-3.5 py-2.5 text-caption text-fg-subtle">
                That is the whole flow. This demo account is deleted after 24 hours.
              </p>
            )}
          </>
        )}
      </section>
      {spot && current && <Pointer spot={spot} step={current.title} index={DEMO_STEPS.findIndex((s) => s.id === current.id)} />}
    </>
  );
}
