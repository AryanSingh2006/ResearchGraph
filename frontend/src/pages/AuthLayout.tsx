import type { ReactNode } from 'react';
import { ActivityIcon, FlaskIcon, GraphIcon, LogoMark } from '../components/icons';
import ThemeToggle from '../components/ThemeToggle';

const POINTS = [
  { icon: <GraphIcon size={16} />, title: 'Map your research', text: 'Papers, datasets, code and questions on one linked canvas.' },
  { icon: <ActivityIcon size={16} />, title: 'Work with an agent team', text: 'Agents read, cluster and suggest links. You approve what matters.' },
  { icon: <FlaskIcon size={16} />, title: 'Reproduce results', text: 'Run experiments, keep every fix, compare with the paper.' },
];

export default function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-full">
      <aside className="relative hidden w-[44%] max-w-xl flex-col justify-between overflow-hidden border-r border-border bg-surface p-10 lg:flex">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-60 [background-image:radial-gradient(var(--rg-grid)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
        <div className="relative flex items-center gap-2.5">
          <LogoMark size={30} />
          <span className="text-base font-semibold tracking-tight">ResearchGraph</span>
        </div>
        <div className="relative">
          <h2 className="max-w-sm text-2xl font-semibold leading-tight tracking-tight text-fg">
            From a pile of papers to results you can trust.
          </h2>
          <ul className="mt-8 space-y-5">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-3.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-accent-text">
                  {p.icon}
                </span>
                <div>
                  <p className="text-sm font-medium text-fg">{p.title}</p>
                  <p className="text-[13px] text-fg-subtle">{p.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-fg-subtle">Runs on a laptop. Your data stays in your workspace.</p>
      </aside>

      <main className="relative flex flex-1 items-center justify-center px-4 py-12">
        <div className="absolute right-4 top-4"><ThemeToggle /></div>
        <div className="w-full max-w-[380px] animate-pop-in">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <LogoMark size={28} />
            <span className="text-[15px] font-semibold tracking-tight">ResearchGraph</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-fg-subtle">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
  );
}
