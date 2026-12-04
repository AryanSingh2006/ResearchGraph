import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { EXIT_SLOW, type ExitKind, motionAllowed, playExit } from '../lib/motion';

/**
 * Keeps its child on screen for a short exit after `show` turns false, then unmounts it.
 * The child is rendered as it was last shown, so a drawer keeps its content while it slides away.
 * The wrapper is `display: contents`, so layout is the same as without it.
 */
export default function Presence({ show, exit, duration = EXIT_SLOW, children }:
  { show: boolean; exit: ExitKind; duration?: number; children: ReactNode }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const last = useRef<ReactNode>(null);
  const [leaving, setLeaving] = useState(false);
  const [wasShown, setWasShown] = useState(show);

  if (show) last.current = children;
  // render-time update: start leaving in the same render that `show` turned false, so nothing flickers
  if (show !== wasShown) {
    setWasShown(show);
    setLeaving(!show && motionAllowed());
  }

  useLayoutEffect(() => {
    const el = wrapper.current;
    if (!leaving || !el) return;
    el.inert = true;
    let live = true;
    void playExit(el.firstElementChild, exit, duration).then(() => live && setLeaving(false));
    return () => {
      // shown again mid-exit: drop the held exit frame so the element is back at rest
      live = false;
      el.inert = false;
      el.firstElementChild?.getAnimations?.().forEach((a) => a.cancel());
    };
  }, [leaving, exit, duration]);

  if (!show && !leaving) return null;
  return <div ref={wrapper} className="contents">{show ? children : last.current}</div>;
}
