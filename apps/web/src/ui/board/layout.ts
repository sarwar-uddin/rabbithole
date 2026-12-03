// Deterministic, incremental placement for cards without a stored position.
// Each card is placed relative to its parent, in opening order, avoiding cards already placed,
// so adding a card never moves an existing one.
import type { Card } from '@rabbithole/core';

export interface XY {
  x: number;
  y: number;
}

export const CARD_W = 280;
export const EXHIBIT_W = 300;
const GAP_X = 48;
const GAP_Y = 90;

/** Rough footprint used for collision checks (real heights vary; cards scroll internally). */
export function footprint(c: Card): { w: number; h: number } {
  if (c.lead === 'exhibit') return { w: EXHIBIT_W, h: 430 };
  if (c.lead === 'filing' || c.lead === 'tags') return { w: CARD_W, h: 200 };
  return { w: CARD_W, h: 330 };
}

/** 0, 1, -1, 2, -2, … */
const spiral = (n: number) => (n === 0 ? 0 : n % 2 === 1 ? (n + 1) / 2 : -n / 2);

/** Small, stable rotation (degrees) from the card id. */
export function tilt(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (((h >>> 0) % 1000) / 1000 - 0.5) * 4.4;
}

export function layoutCards(cards: readonly Card[]): Map<string, XY> {
  const out = new Map<string, XY>();
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  const kids = new Map<string, number>();
  const byId = new Map(cards.map((c) => [c.id, c]));

  const hits = (x: number, y: number, w: number, h: number) =>
    rects.some((r) => x < r.x + r.w + GAP_X / 2 && x + w + GAP_X / 2 > r.x && y < r.y + r.h + 20 && y + h + 20 > r.y);

  for (const c of cards) {
    const f = footprint(c);
    let p = c.pos;
    if (!p) {
      const parent = c.parentId ? byId.get(c.parentId) : undefined;
      const pp = c.parentId ? out.get(c.parentId) : undefined;
      if (!parent || !pp) p = { x: 0, y: 0 };
      else {
        const pf = footprint(parent);
        const k = kids.get(parent.id) ?? 0;
        const baseX = pp.x + pf.w / 2 - f.w / 2;
        search: for (let row = 0; row < 8; row++) {
          for (let i = 0; i < 12; i++) {
            const x = baseX + spiral(k + i) * (f.w + GAP_X);
            const y = pp.y + pf.h + GAP_Y + row * (f.h + GAP_Y);
            if (!hits(x, y, f.w, f.h)) {
              p = { x, y };
              break search;
            }
          }
        }
        p ??= { x: baseX, y: pp.y + pf.h + GAP_Y };
      }
    }
    if (c.parentId) kids.set(c.parentId, (kids.get(c.parentId) ?? 0) + 1);
    rects.push({ ...p, ...f });
    out.set(c.id, p);
  }
  return out;
}
