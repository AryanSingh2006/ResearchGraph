import { useThemeStore } from '../store/themeStore';
import { MoonIcon, SunIcon } from './icons';
import { IconButton } from './ui';

/** Shows a sun in light mode and a moon in dark mode; a click switches to the other one. */
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const theme = useThemeStore((s) => s.theme);
  const toggle = useThemeStore((s) => s.toggle);
  const dark = theme === 'dark';
  return (
    <IconButton
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Dark mode (switch to light)' : 'Light mode (switch to dark)'}
      aria-pressed={dark}
      data-theme={theme}
      onClick={toggle}
      className={`relative overflow-hidden ${className}`}
    >
      <span className={`absolute transition-[transform,opacity] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] ${dark ? 'rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100'}`}>
        <SunIcon size={16} />
      </span>
      <span className={`absolute transition-[transform,opacity] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] ${dark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-50 opacity-0'}`}>
        <MoonIcon size={16} />
      </span>
    </IconButton>
  );
}
