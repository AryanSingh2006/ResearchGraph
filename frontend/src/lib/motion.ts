import { useRef } from 'react';

/** DESIGN.md motion tokens. Exits run at 0.8 of the enter duration with the ease-in curve. */
export const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
export const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';
export const EXIT_BASE = 120;
export const EXIT_SLOW = 150;

export type ExitKind = 'slide-right' | 'slide-down' | 'pop' | 'fade';

const exitFrames: Record<ExitKind, Keyframe[]> = {
  'slide-right': [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(16px)' }],
  'slide-down': [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(24px)' }],
  pop: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(4px) scale(0.98)' }],
  fade: [{ opacity: 1 }, { opacity: 0 }],
};

export function reducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** False with reduced motion and in browsers without the Web Animations API (jsdom in tests). */
export function motionAllowed() {
  return !reducedMotion() && typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';
}

/**
 * Plays an exit on the element and resolves when it is done. Resolves at once when there is nothing to animate:
 * no element, reduced motion, or a browser without the Web Animations API (jsdom in tests).
 */
export function playExit(el: Element | null | undefined, kind: ExitKind, duration = EXIT_BASE): Promise<void> {
  if (!el || !motionAllowed()) return Promise.resolve();
  const anim = el.animate(exitFrames[kind], { duration, easing: EASE_IN, fill: 'forwards' });
  return anim.finished.then(() => undefined, () => undefined);
}

/**
 * Ids that showed up after the first render. The first batch is what the page loaded with and never animates;
 * anything later is news and gets a short arrival.
 */
export function useArrivals(ids: readonly string[] | undefined) {
  const seen = useRef<Set<string> | null>(null);
  const fresh = useRef<Set<string>>(new Set());
  if (!ids) return fresh.current;
  if (!seen.current) {
    seen.current = new Set(ids);
    return fresh.current;
  }
  for (const id of ids) {
    if (!seen.current.has(id)) {
      seen.current.add(id);
      fresh.current.add(id);
    }
  }
  return fresh.current;
}
