import { prettyClassification } from '@rabbithole/core';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useState, type JSX } from 'react';
import { useGame } from '../../game/store.ts';
import { AccuseSheet } from '../accuse/AccuseSheet.tsx';
import { Board } from '../board/Board.tsx';
import { fmtShortDate } from '../common/format.ts';
import { useEscape, usePhone } from '../common/hooks.ts';
import { IconBack, IconClose, IconLeads } from '../common/icons.tsx';
import { LoadingScreen } from '../common/Screen.tsx';
import { Reveal } from '../reveal/Reveal.tsx';
import { Clock } from './Clock.tsx';
import { LeadList } from './LeadDrawer.tsx';
import { TrailStrip } from './TrailStrip.tsx';

export function CaseScreen(props: { onHome(): void; onNextCase(): void }): JSX.Element {
  const kase = useGame((s) => s.kase);
  const state = useGame((s) => s.state);
  const beginAccuse = useGame((s) => s.beginAccuse);
  const phone = usePhone();
  const reduced = useReducedMotion();
  const [sheet, setSheet] = useState(false);
  const [showReveal, setShowReveal] = useState(true);
  const closeSheet = () => setSheet(false);
  useEscape(closeSheet, sheet);

  const phase = state?.phase;
  // On a phase change: re-open the result when revealed, close the leads sheet otherwise.
  const [prevPhase, setPrevPhase] = useState(phase);
  if (phase !== prevPhase) {
    setPrevPhase(phase);
    if (phase === 'revealed') setShowReveal(true);
    if (phase !== 'investigating') setSheet(false);
  }

  if (!kase || !state) return <LoadingScreen label="Opening the case file" />;

  const label =
    state.mode === 'daily' && state.date
      ? `${phone ? 'Daily' : 'Daily case'} · ${fmtShortDate(state.date)}`
      : 'Open case';

  return (
    <div className="desk-bg flex h-dvh flex-col overflow-hidden">
      <header className="z-20 flex items-center gap-2 border-b border-desk-line bg-desk/90 px-2 py-2 backdrop-blur sm:gap-4 sm:px-4">
        <button type="button" onClick={props.onHome} className="icon-btn" aria-label="Back to home">
          <IconBack />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-type text-sm text-chalk sm:text-base">{label}</p>
          <p className="hidden truncate text-xs text-chalk-soft sm:block">{prettyClassification(kase.classification)}</p>
        </div>
        <Clock />
        {phase === 'revealed' ? (
          <button type="button" className="btn-ghost" onClick={() => setShowReveal(true)}>
            Result
          </button>
        ) : (
          <button type="button" className="btn-crimson" onClick={beginAccuse} disabled={phase !== 'investigating'}>
            Accuse
          </button>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1">
          <Board />
          {phone && phase === 'investigating' && (
            <button
              type="button"
              onClick={() => setSheet(true)}
              className="btn-paper absolute right-3 bottom-3 z-10 shadow-xl"
              aria-haspopup="dialog"
              aria-expanded={sheet}
            >
              <IconLeads size={18} />
              Leads
            </button>
          )}
        </main>
        {!phone && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-desk-line bg-desk/80" aria-label="Leads">
            <div className="border-b border-desk-line px-4 py-3">
              <h2 className="font-display text-lg text-chalk">Leads</h2>
              <p className="text-xs text-chalk-soft">Each one costs time. Words underlined in red can be followed for 2 min.</p>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <LeadList />
            </div>
          </aside>
        )}
      </div>

      <TrailStrip />

      {/* Phone: leads as a bottom sheet. */}
      <AnimatePresence>
        {phone && sheet && (
          <motion.div
            className="fixed inset-0 z-40 flex items-end bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeSheet}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Leads"
              className="max-h-[80dvh] w-full overflow-y-auto rounded-t-xl border-t border-desk-line bg-desk px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
              initial={reduced ? { opacity: 0 } : { y: '100%' }}
              animate={reduced ? { opacity: 1 } : { y: 0 }}
              exit={reduced ? { opacity: 0 } : { y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-desk-line" aria-hidden="true" />
              <div className="mb-3 flex items-center justify-between px-1">
                <h2 className="font-display text-lg text-chalk">Leads</h2>
                <button type="button" onClick={closeSheet} className="icon-btn" aria-label="Close leads" autoFocus>
                  <IconClose />
                </button>
              </div>
              <LeadList onPicked={closeSheet} />
              <p className="mt-3 px-1 text-xs text-chalk-soft">Words underlined in red on a card can be followed for 2 min.</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>{phase === 'accusing' && <AccuseSheet key="accuse" />}</AnimatePresence>
      <AnimatePresence>
        {phase === 'revealed' && showReveal && (
          <Reveal key="reveal" onHome={props.onHome} onNextCase={props.onNextCase} onClose={() => setShowReveal(false)} />
        )}
      </AnimatePresence>
    </div>
  );
}
