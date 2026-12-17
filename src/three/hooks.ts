import { useEffect, useRef, useState, type MutableRefObject } from 'react';

const matches = (query: string): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;

/** Live media-query hook (SSR-safe default when matchMedia is unavailable). */
export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => matches(query));
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, [query]);
  return match;
}

/** Users who asked the OS to reduce motion get a static scene. */
export const useReducedMotion = (): boolean => useMediaQuery('(prefers-reduced-motion: reduce)');

/** Phones / coarse pointers: fewer pixels, smaller textures, no antialiasing. */
export const useLowPower = (): boolean => useMediaQuery('(max-width: 768px), (pointer: coarse)');

/** Pause the render loop while the tab is in the background. */
export function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  return hidden;
}

/** Window-level pointer in NDC (-1..1), so a pointer-events:none canvas can still raycast. */
export function usePointer(): MutableRefObject<{ x: number; y: number }> {
  const pointer = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const update = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      pointer.current.y = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    };
    const leave = () => {
      pointer.current.x = 0;
      pointer.current.y = 0;
    };
    window.addEventListener('pointermove', update, { passive: true });
    window.addEventListener('pointerdown', update, { passive: true });
    window.addEventListener('pointerleave', leave);
    return () => {
      window.removeEventListener('pointermove', update);
      window.removeEventListener('pointerdown', update);
      window.removeEventListener('pointerleave', leave);
    };
  }, []);
  return pointer;
}
