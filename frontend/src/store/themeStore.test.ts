import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialTheme, THEME_KEY, useThemeStore } from './themeStore';

afterEach(() => {
  useThemeStore.setState({ theme: 'light' });
  document.documentElement.classList.remove('dark');
  vi.restoreAllMocks();
});

describe('theme store', () => {
  it('uses the saved choice first', () => {
    localStorage.setItem(THEME_KEY, 'dark');
    expect(initialTheme()).toBe('dark');
  });

  it('falls back to the operating system setting', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query.includes('dark') }) as MediaQueryList);
    expect(initialTheme()).toBe('dark');
  });

  it('ignores a broken saved value', () => {
    localStorage.setItem(THEME_KEY, 'purple');
    vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: false }) as MediaQueryList);
    expect(initialTheme()).toBe('light');
  });

  it('toggle switches the class on the page and saves the choice', () => {
    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');

    useThemeStore.getState().toggle();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
  });
});
