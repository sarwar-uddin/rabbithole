import type { LeadOption } from '@rabbithole/core';
import { useGame, useLeadOptions } from '../../game/store.ts';

/** The list of leads with their cost and state. */
export function LeadList(props: { onPicked?(): void }) {
  const options = useLeadOptions();
  const widen = useGame((s) => s.widen);
  const openLead = useGame((s) => s.openLead);
  const pick = (o: LeadOption) => {
    if (!o.available) return;
    if (o.lead === 'widen') widen();
    else if (o.lead !== 'link') openLead(o.lead);
    props.onPicked?.();
  };
  return (
    <ul className="space-y-2">
      {options.map((o) => {
        const state = o.lead === 'widen' ? (o.opened ? 'Fully widened' : null) : o.opened ? 'On the board' : null;
        const short = !o.opened && !o.affordable;
        return (
          <li key={o.lead}>
            <button
              type="button"
              onClick={() => pick(o)}
              disabled={!o.available}
              className="lead-btn group flex w-full items-start gap-3 rounded-md border border-desk-line bg-desk-2 px-3 py-2.5 text-left transition-colors enabled:hover:border-brass/60 enabled:hover:bg-[#1f1916] disabled:opacity-55"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-type text-[0.95rem] text-chalk">{o.title}</span>
                <span className="block text-xs text-chalk-soft">{state ?? (short ? 'Not enough time left.' : o.blurb)}</span>
              </span>
              <span
                className={`shrink-0 pt-0.5 font-type text-sm tabular-nums ${o.opened ? 'text-chalk-soft' : short ? 'text-crimson-hi' : 'text-brass'}`}
              >
                {o.opened ? (o.lead === 'widen' ? '' : 'open') : o.cost !== null ? `${o.cost} min` : ''}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
