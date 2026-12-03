import { Link } from 'react-router-dom';
import { ArrowLeftIcon, LogoMark } from '../components/icons';
import ThemeToggle from '../components/ThemeToggle';

export default function NotFoundPage() {
  return (
    <main className="relative flex min-h-full flex-col items-center justify-center p-8 text-center">
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <LogoMark size={36} />
      <p className="mt-6 text-sm font-medium text-accent-text">404</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm text-fg-subtle">The page you opened does not exist or was moved.</p>
      <Link to="/"
        className="mt-6 inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 text-sm font-medium shadow-xs transition-colors hover:bg-surface-2">
        <ArrowLeftIcon size={15} />
        Back to your workspaces
      </Link>
    </main>
  );
}
