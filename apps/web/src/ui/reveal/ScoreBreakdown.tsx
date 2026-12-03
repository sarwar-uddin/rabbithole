import type { Score } from '@rabbithole/core';
import { distanceWords, fmtInt, yearsWords } from '../common/format.ts';
import { useCountUp } from '../common/hooks.ts';

function Num(props: { value: number; delay: number; decimals?: number; prefix?: string }) {
  const v = useCountUp(props.value, { from: 0, duration: 0.9, delay: props.delay });
  return (
    <span className="font-type text-brass tabular-nums">
      {props.prefix}
      {props.decimals ? v.toFixed(props.decimals) : fmtInt(v)}
    </span>
  );
}

export function ScoreBreakdown(props: { score: Score }) {
  const s = props.score;
  const rows: { label: string; note: string; value: number; decimals?: number; prefix?: string }[] = [
    { label: 'Where', note: distanceWords(s.distanceKm, s.where), value: s.where },
    { label: 'When', note: yearsWords(s.yearsOff), value: s.when },
  ];
  if (s.makerCorrect !== null)
    rows.push({ label: 'Maker', note: s.makerCorrect ? 'Named correctly' : 'Not named', value: s.maker });
  rows.push({ label: 'Clock', note: 'Time left bonus', value: s.clockMultiplier, decimals: 2, prefix: '×' });

  return (
    <div>
      <dl className="divide-y divide-desk-line">
        {rows.map((r, i) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3 py-2">
            <dt>
              <span className="text-xs tracking-[0.2em] text-chalk-soft uppercase">{r.label}</span>
              <span className="ml-2 text-sm text-chalk">{r.note}</span>
            </dt>
            <dd className="text-lg">
              <Num value={r.value} delay={0.3 + i * 0.25} {...(r.decimals ? { decimals: r.decimals } : {})} {...(r.prefix ? { prefix: r.prefix } : {})} />
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-2 flex items-baseline justify-between border-t-2 border-brass/50 pt-3">
        <span className="font-display text-xl text-chalk">Total</span>
        <span className="text-4xl">
          <Num value={s.total} delay={0.3 + rows.length * 0.25} />
        </span>
      </div>
    </div>
  );
}
