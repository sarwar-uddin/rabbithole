import { CLOCK_MINUTES } from '@rabbithole/core';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useMinutesLeft } from '../../game/store.ts';
import { useCountUp } from '../common/hooks.ts';

/** Brass stopwatch: minutes left of the hour. Ticks down when minutes are spent, crimson under 10. */
export function Clock() {
  const left = useMinutesLeft();
  const reduced = useReducedMotion();
  const shown = useCountUp(left, { duration: 0.8 });
  const prev = useRef(left);
  const [spent, setSpent] = useState<{ n: number; key: number } | null>(null);
  useEffect(() => {
    const d = prev.current - left;
    prev.current = left;
    if (d > 0) setSpent({ n: d, key: Date.now() });
  }, [left]);

  const low = left < 10;
  const frac = Math.max(0, Math.min(1, shown / CLOCK_MINUTES));
  const a = frac * 2 * Math.PI;
  const r = 13;
  const x = 16 + r * Math.sin(a);
  const y = 16 - r * Math.cos(a);
  const wedge =
    frac >= 0.999
      ? `M16 3 A13 13 0 1 1 15.99 3 Z`
      : frac <= 0.001
        ? ''
        : `M16 16 L16 3 A13 13 0 ${frac > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;

  return (
    <div
      className={`relative flex items-center gap-2 ${low ? 'text-crimson-hi' : 'text-brass'}`}
      role="timer"
      aria-live="polite"
      aria-label={`${left} minutes left of ${CLOCK_MINUTES}`}
    >
      <motion.svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        aria-hidden="true"
        animate={spent && !reduced ? { rotate: [0, -8, 6, 0] } : {}}
        key={spent?.key ?? 0}
        transition={{ duration: 0.4 }}
      >
        <rect x="13.5" y="0" width="5" height="3" rx="1" fill="currentColor" />
        <circle cx="16" cy="17" r="14.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <g transform="translate(0 1)">
          <path d={wedge} fill="currentColor" opacity="0.35" />
          <line x1="16" y1="16" x2={x} y2={y} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="16" cy="16" r="1.6" fill="currentColor" />
        </g>
      </motion.svg>
      <span className="font-type text-xl tabular-nums leading-none">
        {Math.round(shown)}
        <span className="ml-1 text-xs tracking-widest opacity-80">MIN</span>
      </span>
      <AnimatePresence>
        {spent && !reduced && (
          <motion.span
            key={spent.key}
            className="pointer-events-none absolute -bottom-4 left-8 font-type text-sm text-crimson-hi"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: [0, 1, 1, 0], y: 10 }}
            transition={{ duration: 1.3 }}
            onAnimationComplete={() => setSpent(null)}
            aria-hidden="true"
          >
            −{spent.n}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
