import { WIDEN_STEPS, type Card, type CardContent, prettyClassification } from '@rabbithole/core';
import { useState } from 'react';
import { useGame } from '../../game/store.ts';
import { IconExpand } from '../common/icons.tsx';
import { segText } from '../common/format.ts';
import { CroppedImage } from './CroppedImage.tsx';
import { Lightbox } from './Lightbox.tsx';
import { Segments, ThreadLink } from './Segments.tsx';

export function CardBody(props: { card: Card }) {
  const { card } = props;
  if (card.status === 'loading') return <TypingShimmer />;
  if (card.status === 'error')
    return (
      <div className="font-type text-sm leading-relaxed">
        <p className="text-crimson">{card.error ?? 'The lead went cold.'}</p>
        <p className="mt-1 text-ink-soft">Minutes refunded.</p>
      </div>
    );
  if (!card.content) return null;
  return <Content content={card.content} cardId={card.id} />;
}

function Content(props: { content: CardContent; cardId: string }) {
  const c = props.content;
  switch (c.kind) {
    case 'exhibit':
      return <Exhibit step={c.widenStep} />;
    case 'article':
      return (
        <div className="space-y-2">
          {c.heading && <h3 className="font-type text-base font-bold underline decoration-ink/30 underline-offset-4">{c.heading}</h3>}
          {c.paragraphs.map((p, i) => (
            <p key={i} className="leading-relaxed">
              <Segments segs={p} cardId={props.cardId} />
            </p>
          ))}
        </div>
      );
    case 'facts':
      return (
        <div>
          {c.heading && <h3 className="mb-2 font-type text-base font-bold">{c.heading}</h3>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            {c.facts.map((f, i) => (
              <div key={i} className="contents">
                <dt className="text-xs tracking-wider text-ink-soft uppercase">{f.label}</dt>
                <dd>
                  <Segments segs={f.value} cardId={props.cardId} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      );
    case 'tags':
      return (
        <ul className="flex flex-wrap gap-2" aria-label="Subject tags">
          {c.tags.map((t, i) => (
            <li key={i} className="tag-chip">
              {t.link ? (
                <ThreadLink cardId={props.cardId} target={t.link} text={segText(t.label)} />
              ) : (
                <Segments segs={t.label} cardId={props.cardId} />
              )}
            </li>
          ))}
        </ul>
      );
    case 'filing':
      return (
        <div className="filing-tab">
          <p className="text-xs tracking-[0.2em] text-ink-soft uppercase">Filed under</p>
          <p className="mt-1 text-lg">
            <Segments segs={c.department} cardId={props.cardId} />
          </p>
        </div>
      );
  }
}

function Exhibit(props: { step: number }) {
  const image = useGame((s) => s.kase?.image);
  const classification = useGame((s) => s.kase?.classification);
  const [open, setOpen] = useState(false);
  if (!image) return null;
  return (
    <div>
      <button
        type="button"
        className="nodrag group relative block cursor-zoom-in"
        onClick={() => setOpen(true)}
        aria-label="View the photo larger"
      >
        <CroppedImage src={image.small} step={props.step} focus={image.focus} width={264} maxHeight={330} />
        <span className="absolute right-1.5 bottom-1.5 rounded bg-black/60 p-1 text-chalk opacity-70 group-hover:opacity-100">
          <IconExpand size={14} />
        </span>
      </button>
      <div className="mt-2 flex items-baseline justify-between gap-2 text-sm">
        <span>
          <span className="text-xs tracking-wider text-ink-soft uppercase">Class </span>
          {classification && prettyClassification(classification)}
        </span>
        <span className="text-xs text-ink-soft">
          View {props.step + 1}/{WIDEN_STEPS + 1}
        </span>
      </div>
      <Lightbox
        open={open}
        onClose={() => setOpen(false)}
        src={image.small}
        step={props.step}
        focus={image.focus}
        caption={`Exhibit A · view ${props.step + 1} of ${WIDEN_STEPS + 1}`}
      />
    </div>
  );
}

function TypingShimmer() {
  return (
    <div role="status" aria-live="polite">
      <p className="text-sm text-ink-soft">
        Typing up the report
        <span className="type-caret" aria-hidden="true" />
      </p>
      <div className="mt-3 space-y-2" aria-hidden="true">
        {[92, 78, 85, 60].map((w, i) => (
          <div key={i} className="shimmer-line" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} />
        ))}
      </div>
    </div>
  );
}
