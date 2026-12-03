import { CLOCK_MINUTES, LEAD_COSTS, LEAD_LABELS, WIDEN_COSTS, WIDEN_STEPS } from './rules.ts';
import type { Case, GameState, LeadKind } from './types.ts';

export type OpenableLead = Exclude<LeadKind, 'link' | 'widen'>;
export const OPENABLE: readonly OpenableLead[] = ['tags', 'material', 'witness', 'maker', 'filing'];

/** Does this case have data for the lead at all? */
export function leadExists(kase: Case, lead: LeadKind): boolean {
  const l = kase.leads;
  switch (lead) {
    case 'widen':
    case 'link':
      return true;
    case 'tags':
      return (l.tags?.length ?? 0) > 0;
    case 'material':
      return !!l.medium?.text;
    case 'witness':
      return (l.witness?.length ?? 0) > 0;
    case 'maker':
      return !!kase.answer.maker && !!(l.maker?.wiki || l.maker?.extract);
    case 'filing':
      return !!l.department;
  }
}

export const minutesLeft = (s: GameState) => Math.max(0, CLOCK_MINUTES - s.elapsed);

export function widenCost(s: GameState): number | null {
  return s.widenStep >= WIDEN_STEPS ? null : WIDEN_COSTS[s.widenStep]!;
}

export interface LeadOption {
  lead: LeadKind;
  title: string;
  blurb: string;
  /** null = no more steps (widen fully used). */
  cost: number | null;
  opened: boolean;
  affordable: boolean;
  /** Can be clicked right now. */
  available: boolean;
}

/** The lead drawer: every lead this case has, with its current state. Excludes 'link'. */
export function leadOptions(kase: Case, s: GameState): LeadOption[] {
  const left = minutesLeft(s);
  const investigating = s.phase === 'investigating';
  const out: LeadOption[] = [];
  const wc = widenCost(s);
  out.push({
    lead: 'widen',
    ...LEAD_LABELS.widen,
    cost: wc,
    opened: wc === null,
    affordable: wc !== null && wc <= left,
    available: investigating && wc !== null && wc <= left,
  });
  for (const lead of OPENABLE) {
    if (!leadExists(kase, lead)) continue;
    const cost = LEAD_COSTS[lead];
    const opened = s.cards.some((c) => c.lead === lead);
    out.push({
      lead,
      ...LEAD_LABELS[lead],
      cost,
      opened,
      affordable: cost <= left,
      available: investigating && !opened && cost <= left,
    });
  }
  return out;
}
