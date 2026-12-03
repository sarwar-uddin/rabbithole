// The game store: holds the current case + GameState, runs the pure core reducer, and fires
// async loaders for new cards. UI components read `useGame` and call its actions.
import {
  type Case,
  type GameState,
  type Guess,
  type Intent,
  type LeadOption,
  type Mode,
  type Redactor,
  lastCardId,
  leadOptions,
  makeRedactor,
  minutesLeft,
  newGame,
  reduce,
} from '@rabbithole/core';
import { create } from 'zustand';
import { loadCardContent } from '../data/loaders.ts';
import { saveGame } from '../data/log.ts';

export interface GameStore {
  kase: Case | null;
  state: GameState | null;
  redactor: Redactor | null;

  /** Start a fresh game, or resume a saved state for the same case. */
  start(kase: Case, opts: { mode: Mode; poolVersion: string; date?: string; resume?: GameState }): void;
  dispatch(intent: Intent): void;

  // Convenience actions (all no-ops when not allowed by the rules).
  widen(): void;
  openLead(lead: 'tags' | 'material' | 'witness' | 'maker' | 'filing', parentId?: string): void;
  followLink(fromCardId: string, target: string, title: string): void;
  moveCard(cardId: string, pos: { x: number; y: number }): void;
  beginAccuse(): void;
  cancelAccuse(): void;
  accuse(guess: Guess): void;
}

export const useGame = create<GameStore>((set, get) => {
  function run(intent: Intent) {
    const { kase, state, redactor } = get();
    if (!kase || !state || !redactor) return;
    const next = reduce(state, intent, kase);
    if (next === state) return;
    set({ state: next });
    saveGame(next, kase);
    // A new card was added → load its content.
    if (next.cards.length > state.cards.length) {
      const card = next.cards.find((c) => c.id === lastCardId(next))!;
      loadCardContent(kase, card, redactor).then(
        (content) => get().dispatch({ type: 'contentLoaded', cardId: card.id, content }),
        (err: unknown) =>
          get().dispatch({
            type: 'contentFailed',
            cardId: card.id,
            error: err instanceof Error ? err.message : 'The lead went cold.',
          }),
      );
    }
  }

  return {
    kase: null,
    state: null,
    redactor: null,
    start(kase, opts) {
      const state =
        opts.resume && opts.resume.caseId === kase.id
          ? // Cards stuck "loading" from a previous session: retry is simplest as error+refund.
            opts.resume.cards.some((c) => c.status === 'loading')
            ? opts.resume.cards
                .filter((c) => c.status === 'loading')
                .reduce(
                  (s, c) => reduce(s, { type: 'contentFailed', cardId: c.id, error: 'Lost in transit. Minutes refunded.' }, kase),
                  opts.resume,
                )
            : opts.resume
          : newGame(kase, {
              mode: opts.mode,
              poolVersion: opts.poolVersion,
              now: new Date().toISOString(),
              ...(opts.date ? { date: opts.date } : {}),
            });
      set({ kase, state, redactor: makeRedactor(kase.redactions) });
      saveGame(state, kase);
    },
    dispatch: run,
    widen: () => run({ type: 'widen' }),
    openLead: (lead, parentId) => run({ type: 'openLead', lead, ...(parentId ? { parentId } : {}) }),
    followLink: (fromCardId, target, title) => run({ type: 'followLink', fromCardId, target, title }),
    moveCard: (cardId, pos) => run({ type: 'moveCard', cardId, pos }),
    beginAccuse: () => run({ type: 'beginAccuse' }),
    cancelAccuse: () => run({ type: 'cancelAccuse' }),
    accuse: (guess) => run({ type: 'accuse', guess, now: new Date().toISOString() }),
  };
});

/** Derived view helpers for components. */
export function useLeadOptions(): LeadOption[] {
  const kase = useGame((s) => s.kase);
  const state = useGame((s) => s.state);
  return kase && state ? leadOptions(kase, state) : [];
}

export function useMinutesLeft(): number {
  const state = useGame((s) => s.state);
  return state ? minutesLeft(state) : 0;
}
