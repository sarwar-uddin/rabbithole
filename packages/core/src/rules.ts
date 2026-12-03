import type { LeadKind } from './types.ts';

/** Game-minute budget for a case. */
export const CLOCK_MINUTES = 60;

/** Exhibit photo zoom per widen step: step 0 is the opening crop, last step is the whole object. */
export const WIDEN_ZOOM = [4, 2.4, 1.5, 1] as const;
export const WIDEN_STEPS = WIDEN_ZOOM.length - 1;
/** Cost of widening from step i to i+1. */
export const WIDEN_COSTS = [4, 6, 10] as const;

export const LEAD_COSTS: Record<Exclude<LeadKind, 'widen'>, number> = {
  tags: 3,
  material: 5,
  witness: 6,
  maker: 12,
  filing: 15,
  link: 2,
};

export const LEAD_LABELS: Record<LeadKind, { title: string; blurb: string }> = {
  widen: { title: 'Widen the photo', blurb: 'Pull the camera back.' },
  tags: { title: 'Subject tags', blurb: 'What the museum says is in it.' },
  material: { title: 'Lab report', blurb: 'What it is made of, and how.' },
  witness: { title: 'Witness statement', blurb: 'Facts from the record.' },
  maker: { title: "Maker's file", blurb: 'Who made it. Name withheld.' },
  filing: { title: 'Filing cabinet', blurb: 'Which department keeps it. Strong lead, costly.' },
  link: { title: 'Follow the thread', blurb: 'Open a linked article.' },
};

/** Maker bonus points when the case has a known maker and the guess matches. */
export const MAKER_BONUS = 1500;
