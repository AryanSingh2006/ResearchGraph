import { Link } from 'react-router-dom';
import { LogoMark } from '../components/icons';
import ThemeToggle from '../components/ThemeToggle';
import { Button, buttonClass, ErrorText } from '../components/ui';
import { DEMO_STEPS } from '../lib/demoGuide';
import { useStartDemo } from './landing/hooks';
import ProductMap from './landing/ProductMap';
import { Agents, Experiments, Gaps, h2Class, leadClass, Loop, Offline, Replay, sectionClass, wrap } from './landing/Sections';

const NAV = [['Demo', '#demo'], ['How it works', '#loop'], ['Agents', '#agents'], ['Runs offline', '#offline']];

export default function LandingPage() {
  const demo = useStartDemo();
  const startDemo = () => demo.mutate();

  return (
    <div className="min-h-full bg-bg text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-float">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-border bg-bg">
        <div className={`${wrap} flex h-14 items-center gap-3 sm:gap-6`}>
          <Link to="/" className="-ml-1 flex h-11 items-center gap-2.5 rounded-md px-1" aria-label="ResearchGraph home">
            <LogoMark size={24} />
            <span className="text-title-sm text-fg">ResearchGraph</span>
          </Link>
          <nav aria-label="Page" className="hidden gap-1 md:flex">
            {NAV.map(([label, href]) => (
              <a key={href} href={href} className="rounded-md px-2.5 py-1.5 text-body-sm text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg">{label}</a>
            ))}
          </nav>
          <span className="flex-1" />
          <ThemeToggle className="pointer-coarse:h-11 pointer-coarse:w-11" />
          <span className="hidden sm:block"><Link to="/login" className={buttonClass('ghost', 'sm')}>Sign in</Link></span>
          <Link to="/register" className={buttonClass('secondary', 'sm')}>Get started</Link>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">
        <section aria-labelledby="hero-h" className="relative overflow-hidden">
          <div aria-hidden="true" className="absolute inset-0 -z-0 [background-image:radial-gradient(var(--rg-grid)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
          <div className={`${wrap} relative pt-16 text-center sm:pt-24`}>
            <h1 id="hero-h" className="lp-rise mx-auto max-w-[16ch] text-balance text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[56px]">
              One map for your research question
            </h1>
            <p className="lp-rise mx-auto mt-5 max-w-[52ch] text-[16px] leading-[1.55] text-fg-muted [animation-delay:80ms] sm:text-[18px]">
              Papers, datasets, code and results on a single canvas. Agents read, sort and run experiments, and you approve what matters.
            </p>
            <div className="lp-rise mt-8 flex flex-col items-center justify-center gap-3 [animation-delay:160ms] sm:flex-row">
              <Button className="w-full sm:w-auto" onClick={startDemo} loading={demo.isPending}>
                {demo.isPending ? 'Setting up the demo…' : 'Try the live demo'}
              </Button>
              <Link to="/register" className={`${buttonClass('secondary')} w-full sm:w-auto`}>Create an account</Link>
            </div>
            <div className="mt-3 min-h-5"><ErrorText error={demo.error} /></div>

            <div className="lp-rise mx-auto mt-6 max-w-[1056px] overflow-hidden rounded-t-xl border border-b-0 border-border-strong bg-bg text-left shadow-float [animation-delay:240ms] sm:mt-10">
              <div className="flex h-10 items-center gap-2 border-b border-border bg-bg px-3.5">
                <LogoMark size={18} />
                <span className="min-w-0 truncate text-label text-fg">Dropout in small networks</span>
                <span className="ml-auto hidden font-mono text-mono-sm tabular-nums text-fg-subtle sm:inline">7 nodes / 6 links</span>
              </div>
              <div className="p-3 sm:p-5"><ProductMap animate /></div>
            </div>
          </div>
        </section>

        <section id="demo" aria-labelledby="demo-h" className={`${sectionClass} scroll-mt-14`}>
          <div className={`${wrap} grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16`}>
            <div>
              <h2 id="demo-h" className={h2Class}>Try the whole flow in one click</h2>
              <p className={leadClass}>
                Load a ready workspace: the Dropout paper, the two-moons dataset, a question and an experiment waiting
                for your approval. Then follow five steps.
              </p>
              <div className="mt-8">
                <Button onClick={startDemo} loading={demo.isPending}>{demo.isPending ? 'Setting up the demo…' : 'Load demo workspace'}</Button>
                <p className="mt-3 max-w-[44ch] text-body-sm text-fg-subtle">
                  Opens in a private demo account. There is nothing to fill in, and it is deleted after 24 hours.
                </p>
              </div>
            </div>
            <ol className="overflow-hidden rounded-xl border border-border bg-surface">
              {DEMO_STEPS.map((step, i) => (
                <li key={step.id} className={`flex gap-4 px-5 py-4 ${i ? 'border-t border-border' : ''}`}>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-mono-sm tabular-nums text-accent-text">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="text-label text-fg">{step.title}</p>
                    <p className="mt-0.5 text-body-sm text-fg-subtle">{step.hint}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <Gaps />
        <Loop />
        <Agents />
        <Experiments />
        <Offline />
        <Replay />

        <section aria-labelledby="close-h" className={`${sectionClass} text-center`}>
          <div className={wrap}>
            <h2 id="close-h" className={`${h2Class} mx-auto max-w-[18ch]`}>Start with one question</h2>
            <p className={`${leadClass} mx-auto`}>Open the demo to look around, or create an account and add your first paper.</p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button className="w-full sm:w-auto" onClick={startDemo} loading={demo.isPending}>Try the live demo</Button>
              <Link to="/register" className={`${buttonClass('secondary')} w-full sm:w-auto`}>Create an account</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-8">
        <div className={`${wrap} flex flex-col gap-3 text-body-sm text-fg-subtle sm:flex-row sm:items-center`}>
          <span className="flex items-center gap-2 text-fg"><LogoMark size={18} />ResearchGraph</span>
          <Link to="/login" className="hover:text-fg sm:ml-4">Sign in</Link>
          <Link to="/register" className="hover:text-fg">Create an account</Link>
          <span className="sm:ml-auto">Built for the NavUtkarsh x Leo Hackathon 2026</span>
        </div>
      </footer>
    </div>
  );
}
