import { TIMELINE_MAX, TIMELINE_MIN, formatYear, posToYear, yearToPos } from '@rabbithole/core';
import { useId } from 'react';

const TICKS: { y: number; label: string; narrow?: boolean }[] = [
  { y: -3000, label: '3000 BCE' },
  { y: -1000, label: '1000 BCE' },
  { y: 0, label: '1 CE' },
  { y: 1000, label: '1000' },
  { y: 1500, label: '1500' },
  { y: 1800, label: '1800', narrow: true },
  { y: 1900, label: '1900', narrow: true },
  { y: 2000, label: '2000' },
];
const RES = 1000;

/** Coarser nudges further back in time. */
function stepFor(year: number): number {
  if (year >= 1500) return 1;
  if (year >= 1000) return 5;
  if (year >= 0) return 10;
  return 50;
}

export function Timeline(props: { year: number; onYear(y: number): void }) {
  const id = useId();
  const set = (y: number) => props.onYear(Math.max(TIMELINE_MIN, Math.min(TIMELINE_MAX, y)));
  const s = stepFor(props.year);
  const nudges = [-10 * s, -s, s, 10 * s];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-xs tracking-[0.2em] text-chalk-soft uppercase">
          When
        </label>
        <output htmlFor={id} className="font-type text-2xl text-brass tabular-nums" aria-live="polite">
          {formatYear(props.year)}
        </output>
      </div>
      <div className="relative mt-2 px-1">
        <input
          id={id}
          type="range"
          min={0}
          max={RES}
          step={1}
          value={Math.round(yearToPos(props.year) * RES)}
          aria-valuetext={formatYear(props.year)}
          onChange={(e) => set(posToYear(Number(e.currentTarget.value) / RES))}
          className="timeline-range w-full"
        />
        <div className="relative mt-1 h-5" aria-hidden="true">
          {TICKS.map((t, i) => {
            const left = yearToPos(t.y) * 100;
            const align = i === 0 ? 'translate-x-0' : i === TICKS.length - 1 ? '-translate-x-full' : '-translate-x-1/2';
            return (
              <span
                key={t.y}
                className={`absolute top-0 ${align} font-type text-[0.65rem] whitespace-nowrap text-chalk-soft ${t.narrow ? 'hidden sm:inline' : ''}`}
                style={{ left: `${left}%` }}
              >
                <span className="absolute -top-1.5 left-1/2 h-1.5 w-px bg-chalk-soft/50" />
                {t.label}
              </span>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex justify-center gap-2">
        {nudges.map((n) => (
          <button
            key={n}
            type="button"
            className="btn-ghost min-w-14 px-2 py-1 font-type text-sm tabular-nums"
            onClick={() => set(props.year + n)}
            aria-label={`${n < 0 ? 'Earlier' : 'Later'} by ${Math.abs(n)} years`}
          >
            {n < 0 ? '−' : '+'}
            {Math.abs(n)}
          </button>
        ))}
      </div>
    </div>
  );
}
