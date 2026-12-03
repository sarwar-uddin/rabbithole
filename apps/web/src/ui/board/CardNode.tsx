import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { motion, useReducedMotion } from 'motion/react';
import { useGame } from '../../game/store.ts';
import { CardBody } from '../cards/CardBody.tsx';
import { LEAD_STAMP } from '../common/format.ts';
import { RedactedText } from '../common/Redacted.tsx';
import { CARD_W, EXHIBIT_W, tilt } from './layout.ts';

export type CardNodeType = Node<{ cardId: string; fresh: boolean }, 'card'>;

/** A paper index card pinned to the desk. */
export function CardNode(props: NodeProps<CardNodeType>) {
  const card = useGame((s) => s.state?.cards.find((c) => c.id === props.data.cardId));
  const reduced = useReducedMotion();
  if (!card) return null;
  const exhibit = card.lead === 'exhibit';
  const fresh = props.data.fresh && !reduced;

  return (
    <motion.article
      className="paper-card relative text-ink"
      style={{ width: exhibit ? EXHIBIT_W : CARD_W, rotate: tilt(card.id) }}
      initial={fresh ? { opacity: 0, y: -24, scale: 0.96 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 24 }}
      aria-label={`${LEAD_STAMP[card.lead]} card: ${card.title.replace(/█+/g, 'redacted')}`}
    >
      <Handle id="in" type="target" position={Position.Top} isConnectable={false} className="pin-handle" />
      <Handle id="out" type="source" position={Position.Top} isConnectable={false} className="pin-handle" />
      <span className="pushpin" aria-hidden="true" />
      <header className="card-head flex items-start justify-between gap-2 px-4 pt-4 pb-2">
        <div className="min-w-0">
          <p className="text-[0.65rem] tracking-[0.25em] text-crimson uppercase">{LEAD_STAMP[card.lead]}</p>
          {card.title.toLowerCase() !== LEAD_STAMP[card.lead].toLowerCase() && (
            <h2 className="mt-0.5 text-lg leading-tight break-words">
              <RedactedText text={card.title} />
            </h2>
          )}
        </div>
        {card.cost > 0 && <span className="shrink-0 pt-0.5 text-xs text-ink-soft">{card.cost} min</span>}
      </header>
      <div className={`card-body px-4 pb-4 text-[0.92rem] ${exhibit ? '' : 'nowheel nodrag nopan max-h-[300px] overflow-y-auto overscroll-contain'}`}>
        <CardBody card={card} />
      </div>
    </motion.article>
  );
}
