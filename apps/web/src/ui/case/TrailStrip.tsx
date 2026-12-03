import type { Card } from '@rabbithole/core';
import { useEffect, useRef } from 'react';
import { useGame } from '../../game/store.ts';
import { useBoardFocus } from '../board/focus.ts';
import { LEAD_STAMP } from '../common/format.ts';
import { RedactedText } from '../common/Redacted.tsx';

const EMPTY: Card[] = [];

/** Chips for each card in opening order; tap to fly the board to it. */
export function TrailStrip() {
  const cards = useGame((s) => s.state?.cards ?? EMPTY);
  const focus = useBoardFocus((s) => s.focus);
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ left: ref.current.scrollWidth, behavior: 'smooth' });
  }, [cards.length]);
  return (
    <nav aria-label="Your trail" className="border-t border-desk-line bg-desk/95 backdrop-blur">
      <ol ref={ref} className="flex gap-2 overflow-x-auto px-3 py-2 [scrollbar-width:none]">
        {cards.map((c, i) => (
          <li key={c.id} className="flex shrink-0 items-center gap-2">
            {i > 0 && <span className="h-px w-3 bg-crimson" aria-hidden="true" />}
            <button
              type="button"
              onClick={() => focus(c.id)}
              className={`trail-chip max-w-[11rem] truncate rounded-sm px-2.5 py-1 font-type text-xs ${c.status === 'error' ? 'opacity-60' : ''}`}
            >
              <span className="mr-1 text-crimson">{LEAD_STAMP[c.lead]}</span>
              {c.lead === 'link' && <RedactedText text={c.title} />}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
