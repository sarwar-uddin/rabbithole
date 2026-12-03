import { shareText, type Card, type CaseSource } from '@rabbithole/core';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useGame } from '../../game/store.ts';
import { LEAD_STAMP } from '../common/format.ts';
import { useEscape } from '../common/hooks.ts';
import { IconClose, IconExternal } from '../common/icons.tsx';
import { RedactedText } from '../common/Redacted.tsx';
import { RevealMap } from './RevealMap.tsx';
import { ScoreBreakdown } from './ScoreBreakdown.tsx';

const SOURCE_LINK: Record<CaseSource, string> = {
  met: 'View at The Met',
  aic: 'View at the Art Institute of Chicago',
  cma: 'View at the Cleveland Museum of Art',
  wikidata: 'Read more on Wikipedia',
};

export function Reveal(props: { onHome(): void; onNextCase(): void; onClose(): void }) {
  const kase = useGame((s) => s.kase);
  const state = useGame((s) => s.state);
  const reduced = useReducedMotion();
  const [shared, setShared] = useState<string | null>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headRef.current?.focus(), []);
  useEscape(props.onClose);

  // Never show the answer unless the case is actually closed.
  if (!kase || !state || state.phase !== 'revealed') return null;
  const a = kase.answer;
  const score = state.score;
  const guess = state.guess;

  const share = async () => {
    const text = shareText(kase, state, location.href);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setShared('Result copied to clipboard');
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setShared("Couldn't share. Try again.");
    }
    window.setTimeout(() => setShared(null), 2500);
  };

  const up = (delay: number) =>
    reduced
      ? {}
      : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.4 } };

  const details = [a.maker?.name, a.culture, a.period, a.movement, a.genre].filter((x): x is string => !!x);

  return (
    <motion.div
      className="fixed inset-0 z-50 overflow-y-auto bg-desk/95 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reveal-title"
    >
      <div className="mx-auto max-w-5xl px-4 pt-4 pb-10 md:px-6">
        <div className="flex items-center justify-between">
          <motion.p
            className="stamp font-type text-sm tracking-[0.3em] text-crimson uppercase"
            initial={reduced ? false : { scale: 2.2, opacity: 0, rotate: -12 }}
            animate={{ scale: 1, opacity: 1, rotate: -4 }}
            transition={{ type: 'spring', stiffness: 400, damping: 18 }}
          >
            Case closed
          </motion.p>
          <button type="button" className="btn-ghost gap-1" onClick={props.onClose} aria-label="Back to the board">
            <IconClose size={16} />
            <span className="hidden sm:inline">Board</span>
          </button>
        </div>

        <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          {/* The object */}
          <motion.figure {...up(0.1)} className="paper-card paper-plain self-start p-3 text-ink">
            <a href={kase.image.full} target="_blank" rel="noreferrer" className="block" aria-label="Open the full image (new tab)">
              <img src={kase.image.small} alt={a.title} className="max-h-[60vh] w-full bg-desk object-contain" />
            </a>
            <figcaption className="mt-3 px-1">
              <h2 id="reveal-title" ref={headRef} tabIndex={-1} className="font-display text-2xl leading-tight outline-none">
                {a.title}
              </h2>
              <p className="mt-1 font-type">
                {a.place.label} · {a.dateText}
              </p>
              {details.length > 0 && <p className="mt-1 text-sm text-ink-soft">{details.join(' · ')}</p>}
              <p className="mt-2 text-xs text-ink-soft">{a.credit}</p>
              <a href={a.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm text-crimson underline underline-offset-2">
                {SOURCE_LINK[kase.source] ?? 'View the source'}
                <IconExternal size={14} />
              </a>
            </figcaption>
          </motion.figure>

          <div className="space-y-6">
            {guess && (
              <motion.div {...up(0.25)} className="overflow-hidden rounded-md ring-1 ring-desk-line">
                <RevealMap guess={guess} truth={a.place} label={a.place.label} />
                <p className="flex flex-wrap justify-between gap-2 bg-desk-2 px-3 py-1.5 text-xs text-chalk-soft">
                  <span>
                    <span className="mr-1 inline-block size-2 rounded-full bg-crimson" aria-hidden="true" />
                    Your pin
                  </span>
                  <span>
                    <span className="mr-1 inline-block size-2 rounded-full bg-brass" aria-hidden="true" />
                    {a.place.label}
                  </span>
                </p>
              </motion.div>
            )}
            {score && (
              <motion.div {...up(0.4)}>
                <ScoreBreakdown score={score} />
              </motion.div>
            )}
            <motion.div {...up(0.55)} className="flex flex-wrap gap-2">
              <button type="button" className="btn-crimson flex-1" onClick={props.onNextCase}>
                Next case
              </button>
              <button type="button" className="btn-ghost flex-1" onClick={() => void share()}>
                Share
              </button>
              <button type="button" className="btn-ghost flex-1" onClick={props.onHome}>
                Home
              </button>
            </motion.div>
            <p className="min-h-5 text-center text-sm text-brass" role="status" aria-live="polite">
              {shared}
            </p>
          </div>
        </div>

        <motion.section {...up(0.7)} className="mt-8" aria-labelledby="trail-title">
          <h3 id="trail-title" className="font-display text-xl text-chalk">
            Your rabbit hole
          </h3>
          <ol className="mt-3 flex flex-wrap items-center gap-y-2">
            {state.cards.map((c, i) => (
              <TrailItem key={c.id} card={c} first={i === 0} />
            ))}
          </ol>
          {state.widenStep > 0 && <p className="mt-2 text-sm text-chalk-soft">Widened the photo {state.widenStep}×.</p>}
        </motion.section>
      </div>
    </motion.div>
  );
}

function TrailItem(props: { card: Card; first: boolean }) {
  const c = props.card;
  return (
    <li className="flex items-center">
      {!props.first && <span className="mx-1.5 h-px w-4 bg-crimson" aria-hidden="true" />}
      <span className={`trail-chip rounded-sm px-2.5 py-1 font-type text-xs ${c.status === 'error' ? 'line-through opacity-60' : ''}`}>
        <span className="mr-1 text-crimson">{LEAD_STAMP[c.lead]}</span>
        {c.title.toLowerCase() !== LEAD_STAMP[c.lead].toLowerCase() && <RedactedText text={c.title} />}
      </span>
    </li>
  );
}
