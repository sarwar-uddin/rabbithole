/** 1889 → "1889", -1294 → "1294 BCE", 0 → "1 BCE" style is avoided: 0 shows as "1 CE". */
export function formatYear(y: number): string {
  if (y < 0) return `${-y} BCE`;
  if (y === 0) return '1 CE';
  if (y < 1000) return `${y} CE`;
  return String(y);
}

/** Timeline slider: map year ↔ 0..1 position. Recent centuries get more room. */
export const TIMELINE_MIN = -3000;
export const TIMELINE_MAX = 2000;
const K = 0.0011;
const f = (y: number) => -Math.log1p(K * (TIMELINE_MAX + 50 - y));
const F0 = f(TIMELINE_MIN);
const F1 = f(TIMELINE_MAX);
export function yearToPos(y: number): number {
  const c = Math.min(TIMELINE_MAX, Math.max(TIMELINE_MIN, y));
  return (f(c) - F0) / (F1 - F0);
}
export function posToYear(p: number): number {
  const t = F0 + Math.min(1, Math.max(0, p)) * (F1 - F0);
  return Math.round(TIMELINE_MAX + 50 - Math.expm1(-t) / K);
}

/** "ceramics-porcelain" → "Ceramics · Porcelain", "armor for man" → "Armor for man". */
export function prettyClassification(c: string): string {
  return c
    .split(/\s*-\s*|\s*\|\s*/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' · ');
}
