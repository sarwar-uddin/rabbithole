import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useGame, useMinutesLeft } from '../../game/store.ts';
import { fmtLatLon } from '../common/format.ts';
import { useEscape } from '../common/hooks.ts';
import { IconClose } from '../common/icons.tsx';
import { MakerInput } from './MakerInput.tsx';
import { Timeline } from './Timeline.tsx';
import { MAP_H, MAP_W, WorldMap, type Pin } from './WorldMap.tsx';

/** Pin where on the map, set when on the timeline, optionally name the maker. */
export function AccuseSheet() {
  const hasMaker = useGame((s) => !!s.kase?.answer.maker);
  const accuse = useGame((s) => s.accuse);
  const cancelAccuse = useGame((s) => s.cancelAccuse);
  const timeUp = useMinutesLeft() <= 0;
  const reduced = useReducedMotion();
  const [pin, setPin] = useState<Pin | null>(null);
  const [year, setYear] = useState(1500);
  const [maker, setMaker] = useState('');
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headRef.current?.focus(), []);
  useEscape(cancelAccuse, !timeUp);

  const submit = () => {
    if (!pin) return;
    const m = maker.trim();
    accuse({ lat: pin.lat, lon: pin.lon, year, ...(hasMaker && m ? { maker: m } : {}) });
  };

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/70 backdrop-blur-[2px] md:items-center md:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="accuse-title"
        className="flex w-full max-w-5xl flex-col overflow-y-auto border-desk-line bg-desk-2 shadow-2xl md:max-h-full md:rounded-xl md:border"
        initial={reduced ? { opacity: 0 } : { y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={reduced ? { opacity: 0 } : { y: 40, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      >
        <header className="flex items-start justify-between gap-3 border-b border-desk-line px-4 py-3">
          <div>
            <h2 id="accuse-title" ref={headRef} tabIndex={-1} className="font-display text-2xl text-chalk outline-none">
              {timeUp ? "Time's up" : 'Make your accusation'}
            </h2>
            <p className="text-sm text-chalk-soft">
              {timeUp ? 'The clock has run out. Make your accusation.' : 'Where was it made, and when?'}
            </p>
          </div>
          {!timeUp && (
            <button type="button" className="icon-btn" onClick={cancelAccuse} aria-label="Back to the board">
              <IconClose />
            </button>
          )}
        </header>

        <div className="p-3 md:p-4">
          <div
            className="mx-auto overflow-hidden rounded-md ring-1 ring-desk-line"
            style={{ aspectRatio: `${MAP_W} / ${MAP_H}`, maxWidth: `max(320px, calc((100dvh - 430px) * ${MAP_W / MAP_H}))` }}
          >
            <WorldMap pin={pin} onPin={setPin} className="h-full w-full" />
          </div>
          <p className="mt-2 flex items-center justify-between gap-2 font-type text-sm" aria-live="polite">
            <span className="text-xs tracking-[0.2em] text-chalk-soft uppercase">Where</span>
            <span className={pin ? 'text-brass' : 'text-chalk-soft'}>
              {pin ? fmtLatLon(pin.lat, pin.lon) : 'Tap the map to drop a pin'}
            </span>
          </p>
        </div>

        <div className="grid gap-5 px-3 pb-3 md:grid-cols-[1fr_auto] md:items-end md:px-4 md:pb-4">
          <div className="space-y-5">
            <Timeline year={year} onYear={setYear} />
            {hasMaker && <MakerInput value={maker} onChange={setMaker} />}
          </div>
          <div className="flex gap-2 md:flex-col">
            {!timeUp && (
              <button type="button" className="btn-ghost flex-1" onClick={cancelAccuse}>
                Keep digging
              </button>
            )}
            <button type="button" className="btn-crimson flex-1 px-6 py-3 text-lg" disabled={!pin} onClick={submit}>
              Accuse
            </button>
          </div>
        </div>
      </motion.section>
    </motion.div>
  );
}
