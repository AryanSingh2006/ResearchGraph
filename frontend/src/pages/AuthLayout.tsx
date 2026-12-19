import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import mapDark from '../assets/map-dark.png';
import mapLight from '../assets/map-light.png';
import { LogoMark } from '../components/icons';
import ThemeToggle from '../components/ThemeToggle';

// The pictures are screenshots of a real workspace (scripts/seed-demo.mjs), one per theme.
const MAP_ALT = 'A ResearchGraph map: the question "Does dropout prevent overfitting in small networks?" linked to papers, '
  + 'a note, a dataset, a training script and a result, grouped into the topics Regularisation and Reproduction.';

export default function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="wrap flex min-h-full flex-col bg-bg lg:grid lg:h-screen lg:grid-cols-[minmax(420px,520px)_1fr] lg:overflow-hidden">
      <section aria-labelledby="auth-title" className="flex min-h-svh flex-col px-5 pb-12 pt-3 sm:px-10 lg:h-screen lg:min-h-0 lg:overflow-y-auto lg:px-14 lg:pb-8 lg:pt-6">
        <div className="flex h-11 items-center justify-between">
          <Link to="/" className="-ml-1 flex h-11 items-center gap-2.5 rounded-md px-1 focus-visible:outline-2 focus-visible:outline-accent">
            <LogoMark size={26} />
            <span className="text-title-sm text-fg">ResearchGraph</span>
          </Link>
          <ThemeToggle className="pointer-coarse:h-11 pointer-coarse:w-11" />
        </div>

        <div className="flex flex-1 items-center pt-10 sm:pt-16 lg:pt-0">
          <div className="w-full max-w-[360px] animate-pop-in">
            <h1 id="auth-title" className="text-title-lg text-fg">{title}</h1>
            {subtitle && <p className="mt-2 text-body text-fg-muted">{subtitle}</p>}
            {/* 44px fields and buttons on touch screens (DESIGN.md, phone layout) */}
            <div className="mt-8 max-lg:[&_button]:h-11 max-lg:[&_input]:h-11">{children}</div>
          </div>
        </div>

        <p className="mt-10 text-caption text-fg-subtle">
          Built with Spring Boot, React and PostgreSQL. Experiments run in an isolated container.
        </p>
      </section>

      <section aria-labelledby="auth-map-heading"
        className="flex min-h-svh flex-col overflow-hidden border-t border-border bg-surface lg:h-screen lg:min-h-0 lg:border-l lg:border-t-0">
        <div className="max-w-[600px] px-5 pt-12 sm:px-10 lg:px-14 lg:pt-20">
          <h2 id="auth-map-heading" className="text-balance text-title text-fg">
            Papers, datasets, code and results on one research map
          </h2>
          <p className="mt-3 max-w-[52ch] text-body text-fg-muted">
            Agents read what you add, sort it into topics and suggest links between ideas.
            Nothing joins the map or runs until you approve it.
          </p>
        </div>

        <div className="mt-10 ml-5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-tl-xl bg-bg shadow-modal motion-safe:animate-slide-up sm:ml-10 lg:mt-12 lg:ml-14">
          <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-bg px-3.5">
            <LogoMark size={18} />
            <span className="min-w-0 truncate text-label text-fg">Dropout in small networks</span>
            <span className="ml-auto mr-4 hidden shrink-0 font-mono sm:inline text-mono-sm tabular-nums text-fg-subtle">
              7 nodes / 6 links
            </span>
          </div>
          <div className="relative min-h-[360px] flex-1 overflow-hidden lg:min-h-[420px]">
            <img src={mapLight} alt={MAP_ALT} width={1200} height={760} decoding="async"
              className="absolute -left-[124px] -top-[48px] w-[880px] max-w-none dark:hidden sm:-left-[190px] sm:w-[1160px] lg:-left-[180px] lg:-top-[40px] lg:w-[1240px]" />
            <img src={mapDark} alt={MAP_ALT} width={1200} height={760} decoding="async"
              className="absolute -left-[104px] -top-[44px] hidden w-[760px] max-w-none dark:block sm:-left-[190px] sm:w-[1160px] lg:-left-[180px] lg:-top-[40px] lg:w-[1240px]" />
          </div>
        </div>
      </section>
    </main>
  );
}
