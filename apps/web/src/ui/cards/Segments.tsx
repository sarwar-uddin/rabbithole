import { LEAD_COSTS, type Segment } from '@rabbithole/core';
import { useId, useRef, useState } from 'react';
import { useGame, useMinutesLeft } from '../../game/store.ts';
import { useBoardFocus } from '../board/focus.ts';
import { RedactionBar } from '../common/Redacted.tsx';
import { Tip, tipAnchor } from '../common/Tip.tsx';

/** Render a run of segments. Text only ever goes through React text nodes. */
export function Segments(props: { segs: readonly Segment[]; cardId: string }) {
  return (
    <>
      {props.segs.map((s, i) =>
        s.redacted ? (
          <RedactionBar key={i} length={s.text.length} />
        ) : s.link ? (
          <ThreadLink key={i} cardId={props.cardId} target={s.link} text={s.text} />
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

/** A followable word: opens a new card (2 min) or focuses the card already on the board. */
export function ThreadLink(props: { cardId: string; target: string; text: string; className?: string }) {
  const existing = useGame((s) => s.state?.cards.find((c) => c.target === props.target)?.id);
  const investigating = useGame((s) => s.state?.phase === 'investigating');
  const left = useMinutesLeft();
  const followLink = useGame((s) => s.followLink);
  const focus = useBoardFocus((s) => s.focus);
  const cost = LEAD_COSTS.link;
  const canFollow = investigating && left >= cost;
  const disabled = !existing && !canFollow;

  const ref = useRef<HTMLButtonElement>(null);
  const [tipAt, setTipAt] = useState<{ x: number; y: number } | null>(null);
  const tip = tipAt !== null;
  const setTip = (on: boolean) => setTipAt(on ? tipAnchor(ref.current) : null);
  const press = useRef<{ timer: number; long: boolean } | null>(null);
  const tipId = useId();

  const label = existing
    ? 'On the board: go to card'
    : !investigating
      ? 'The board is closed'
      : canFollow
        ? `Follow the thread: ${cost} min`
        : `Not enough time (${cost} min)`;

  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`thread-link nodrag ${existing ? 'is-open' : ''} ${props.className ?? ''}`}
        aria-disabled={disabled || undefined}
        aria-describedby={tip ? tipId : undefined}
        aria-label={`${props.text}. ${label}`}
        onMouseEnter={() => setTip(true)}
        onMouseLeave={() => setTip(false)}
        onFocus={() => setTip(true)}
        onBlur={() => setTip(false)}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') return;
          const p = { timer: 0, long: false };
          p.timer = window.setTimeout(() => {
            p.long = true;
            setTip(true);
          }, 420);
          press.current = p;
        }}
        onPointerUp={() => {
          if (press.current) window.clearTimeout(press.current.timer);
        }}
        onPointerCancel={() => {
          if (press.current) window.clearTimeout(press.current.timer);
          press.current = null;
          setTip(false);
        }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          if (press.current?.long) {
            // A long-press only shows the cost.
            press.current = null;
            window.setTimeout(() => setTip(false), 1200);
            return;
          }
          press.current = null;
          if (existing) focus(existing);
          else if (canFollow) followLink(props.cardId, props.target, props.text);
        }}
      >
        {props.text}
      </button>
      <Tip at={tipAt} id={tipId}>
        {label}
      </Tip>
    </>
  );
}
