import { leadExists, minutesLeft, widenCost } from './leads.ts';
import { CLOCK_MINUTES, LEAD_COSTS, LEAD_LABELS } from './rules.ts';
import { score } from './score.ts';
import type { Card, Case, GameState, Intent, Mode } from './types.ts';

export function newGame(
  kase: Case,
  opts: { mode: Mode; poolVersion: string; now: string; date?: string },
): GameState {
  return {
    caseId: kase.id,
    mode: opts.mode,
    ...(opts.date ? { date: opts.date } : {}),
    poolVersion: opts.poolVersion,
    phase: 'investigating',
    elapsed: 0,
    widenStep: 0,
    cards: [
      {
        id: 'c0',
        parentId: null,
        lead: 'exhibit',
        title: 'Exhibit A',
        status: 'ready',
        content: { kind: 'exhibit', widenStep: 0 },
        openedAt: 0,
        cost: 0,
      },
    ],
    startedAt: opts.now,
  };
}

/** Spend minutes; when the clock runs out the game is forced into accusing. */
/** Out of time = not even the cheapest lead is affordable any more. */
export const outOfTime = (s: GameState) => CLOCK_MINUTES - s.elapsed < LEAD_COSTS.link;

function spend(s: GameState, minutes: number): GameState {
  const next = { ...s, elapsed: Math.min(CLOCK_MINUTES, s.elapsed + minutes) };
  return outOfTime(next) ? { ...next, phase: 'accusing' } : next;
}

function addCard(s: GameState, card: Omit<Card, 'id' | 'openedAt' | 'status'>): GameState {
  const c: Card = { ...card, id: `c${s.cards.length}`, openedAt: s.elapsed, status: 'loading' };
  return spend({ ...s, cards: [...s.cards, c] }, card.cost);
}

const patchCard = (s: GameState, id: string, patch: Partial<Card>): GameState => ({
  ...s,
  cards: s.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
});

/** The id of the card most recently added (the one an async loader should fill). */
export const lastCardId = (s: GameState) => s.cards.at(-1)!.id;

export function reduce(s: GameState, intent: Intent, kase: Case): GameState {
  if (s.phase === 'revealed') return s;
  const investigating = s.phase === 'investigating';
  switch (intent.type) {
    case 'widen': {
      const cost = widenCost(s);
      if (!investigating || cost === null || cost > minutesLeft(s)) return s;
      const step = s.widenStep + 1;
      return spend(
        patchCard({ ...s, widenStep: step }, 'c0', { content: { kind: 'exhibit', widenStep: step } }),
        cost,
      );
    }
    case 'openLead': {
      const { lead } = intent;
      const cost = LEAD_COSTS[lead];
      if (!investigating || !leadExists(kase, lead) || cost > minutesLeft(s)) return s;
      if (s.cards.some((c) => c.lead === lead)) return s;
      const parentId =
        intent.parentId && s.cards.some((c) => c.id === intent.parentId) ? intent.parentId : 'c0';
      return addCard(s, { parentId, lead, title: LEAD_LABELS[lead].title, cost });
    }
    case 'followLink': {
      const cost = LEAD_COSTS.link;
      if (!investigating || cost > minutesLeft(s)) return s;
      if (!s.cards.some((c) => c.id === intent.fromCardId)) return s;
      if (s.cards.some((c) => c.target === intent.target)) return s;
      return addCard(s, {
        parentId: intent.fromCardId,
        lead: 'link',
        title: intent.title,
        target: intent.target,
        cost,
      });
    }
    case 'contentLoaded':
      return patchCard(s, intent.cardId, { status: 'ready', content: intent.content });
    case 'contentFailed': {
      const card = s.cards.find((c) => c.id === intent.cardId);
      if (!card || card.status !== 'loading') return s;
      const refunded = Math.max(0, s.elapsed - card.cost);
      return patchCard(
        { ...s, elapsed: refunded },
        intent.cardId,
        { status: 'error', error: intent.error },
      );
    }
    case 'moveCard':
      return patchCard(s, intent.cardId, { pos: intent.pos });
    case 'beginAccuse':
      return investigating ? { ...s, phase: 'accusing' } : s;
    case 'cancelAccuse':
      return s.phase === 'accusing' && !outOfTime(s) ? { ...s, phase: 'investigating' } : s;
    case 'accuse': {
      if (s.phase !== 'accusing' && !investigating) return s;
      return {
        ...s,
        phase: 'revealed',
        guess: intent.guess,
        score: score(kase, intent.guess, s.elapsed),
        finishedAt: intent.now,
      };
    }
  }
}
