import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** Subscribe to a CSS media query. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Phone-sized layout (bottom sheets, trail strip, no minimap). */
export const usePhone = () => useMediaQuery('(max-width: 767px)');

/** Animated number that eases from its previous value (or `from`) to `value`. */
export function useCountUp(value: number, opts: { from?: number; duration?: number; delay?: number } = {}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(opts.from ?? value);
  const prev = useRef(shown);
  useEffect(() => {
    if (reduced) return;
    const ctl = animate(prev.current, value, {
      duration: opts.duration ?? 0.6,
      delay: opts.delay ?? 0,
      ease: 'easeOut',
      onUpdate: (v) => {
        prev.current = v;
        setShown(v);
      },
    });
    return () => ctl.stop();
  }, [value, reduced, opts.duration, opts.delay]);
  return reduced ? value : shown;
}

/** Close on Escape. */
export function useEscape(onEscape: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onEscape, active]);
}
