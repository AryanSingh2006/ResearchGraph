import { type ReactNode, useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { ChevronDownIcon, LogoMark, LogoutIcon } from './icons';
import ThemeToggle from './ThemeToggle';
import { Avatar, MenuItem, MenuPanel, useDismiss } from './ui';

/** Top bar shared by every signed-in page: logo, breadcrumb, page actions, theme toggle and the user menu. */
export default function AppHeader({ crumbs, children, below }: { crumbs?: ReactNode; children?: ReactNode; below?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-bg">
      <SkipLink />
      <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-4">
        <Link to="/" className="flex shrink-0 items-center gap-2 rounded-lg pr-1 text-fg" aria-label="ResearchGraph home">
          <LogoMark size={24} />
          <span className={`text-title-sm text-fg ${crumbs ? 'hidden lg:inline' : 'hidden sm:inline'}`}>ResearchGraph</span>
        </Link>
        {crumbs && <div className="flex min-w-0 items-center gap-1.5 text-body-sm">{crumbs}</div>}
        <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
          {children}
          <span className="mx-0.5 hidden h-5 w-px bg-border sm:block" />
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
      {below}
    </header>
  );
}

/** First stop for the Tab key: jumps past the header to the page's <main id="main">. */
export function SkipLink() {
  return (
    <a href="#main"
      className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-2 focus:z-50 focus:rounded-md focus:bg-elevated focus:px-3 focus:py-2 focus:text-label focus:text-fg focus:shadow-float focus:outline-2 focus:outline-accent">
      Skip to content
    </a>
  );
}

function UserMenu() {
  const { user, signOut } = useAuthStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const name = user?.displayName ?? 'Account';
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen(!open)}
        className="flex h-9 items-center gap-1 rounded-lg pl-1 pr-1.5 transition-colors hover:bg-surface-2">
        <Avatar name={name} />
        <ChevronDownIcon size={14} className="hidden text-fg-subtle sm:block" />
      </button>
      {open && (
        <MenuPanel>
          <div className="flex items-center gap-2.5 border-b border-border px-2.5 pb-2.5 pt-1.5">
            <Avatar name={name} className="h-8 w-8" />
            <div className="min-w-0">
              <p className="truncate text-label text-fg">{name}</p>
              {user?.email && <p className="truncate text-caption text-fg-subtle">{user.email}</p>}
            </div>
          </div>
          <div className="pt-1">
            <MenuItem icon={<LogoutIcon size={16} />} onClick={signOut}>Sign out</MenuItem>
          </div>
        </MenuPanel>
      )}
    </div>
  );
}
