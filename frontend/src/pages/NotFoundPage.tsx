import { Link } from 'react-router-dom';
import { ArrowLeftIcon, LogoMark } from '../components/icons';
import ThemeToggle from '../components/ThemeToggle';
import { buttonClass } from '../components/ui';

export default function NotFoundPage() {
  return (
    <main className="relative flex min-h-full flex-col items-center justify-center p-8 text-center">
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <LogoMark size={36} />
      <p className="mt-6 font-mono text-mono-sm text-fg-subtle">404</p>
      <h1 className="mt-1 text-title-lg">Page not found</h1>
      <p className="mt-2 max-w-sm text-body text-fg-subtle">The page you opened does not exist or was moved.</p>
      <Link to="/" className={`mt-6 ${buttonClass('secondary')}`}>
        <ArrowLeftIcon size={16} />
        Back to your workspaces
      </Link>
    </main>
  );
}
