import { useMutation } from '@tanstack/react-query';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../../api/auth';
import { startDemoGuide } from '../../lib/demoGuide';
import { useAuthStore } from '../../store/authStore';

/** The one-click demo: a throwaway account with the Dropout sample loaded, then straight into its map. */
export function useStartDemo() {
  const signIn = useAuthStore((s) => s.signIn);
  const navigate = useNavigate();
  return useMutation({
    mutationFn: authApi.demo,
    onSuccess: ({ tokens, workspaceId }) => {
      signIn(tokens);
      startDemoGuide(workspaceId);
      navigate(`/w/${workspaceId}`);
    },
  });
}

/** True once the element has been on screen. Without IntersectionObserver (tests, old browsers) it starts true. */
export function useSeen(ref: RefObject<Element | null>, threshold = 0.35): boolean {
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    }, { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, seen, threshold]);
  return seen;
}

/** Scale that fits a fixed-size stage into the width of its box, never below `min` (the box then crops). */
export function useStageScale(stageWidth: number, min: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, scale: width ? Math.max(width / stageWidth, min) : 1 };
}
