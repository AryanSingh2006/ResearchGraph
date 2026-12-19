import { useState } from 'react';
import { DEMO_STEPS, dismissDemoGuide, toggleDemoStep, useDemoGuide } from '../lib/demoGuide';
import { CheckIcon, ChevronDownIcon, CloseIcon } from './icons';
import { IconButton } from './ui';

/**
 * Checklist for the one-click demo workspace: five things to try, ticked by the visitor. Sits above the zoom
 * controls on the left of the canvas and can be folded or closed; the choice is remembered.
 */
export default function DemoGuide({ workspaceId }: { workspaceId: string }) {
  const guide = useDemoGuide(workspaceId);
  const [open, setOpen] = useState(true);
  if (!guide) return null;
  const count = guide.done.length;

  return (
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
        <ol className="border-t border-border p-1.5">
          {DEMO_STEPS.map((step) => {
            const done = guide.done.includes(step.id);
            return (
              <li key={step.id}>
                <button type="button" role="checkbox" aria-checked={done} onClick={() => toggleDemoStep(step.id)}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
                  <span aria-hidden="true"
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${done ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong'}`}>
                    {done && <CheckIcon size={10} strokeWidth={3} />}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-body-sm ${done ? 'text-fg-subtle line-through' : 'text-fg'}`}>{step.title}</span>
                    {!done && <span className="mt-0.5 block text-caption text-fg-subtle">{step.hint}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
