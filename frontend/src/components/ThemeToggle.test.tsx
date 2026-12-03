import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { THEME_KEY, useThemeStore } from '../store/themeStore';
import ThemeToggle from './ThemeToggle';

afterEach(() => {
  useThemeStore.setState({ theme: 'light' });
  document.documentElement.classList.remove('dark');
});

describe('ThemeToggle', () => {
  it('switches between light and dark mode', async () => {
    render(<ThemeToggle />);
    const button = screen.getByRole('button', { name: 'Switch to dark mode' });
    expect(button).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(button);
    const dark = screen.getByRole('button', { name: 'Switch to light mode' });
    expect(dark).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');

    await userEvent.click(dark);
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass('dark');
  });
});
