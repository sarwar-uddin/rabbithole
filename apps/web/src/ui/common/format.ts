import { REDACTION_CHAR, type LeadKind, type Segment } from '@rabbithole/core';

export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');

export function fmtLatLon(lat: number, lon: number): string {
  const la = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`;
  const lo = `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;
  return `${la}, ${lo}`;
}

/** "2026-12-04" → "4 Dec". */
export function fmtShortDate(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function distanceWords(km: number, where: number): string {
  if (where >= 5000) return `Spot on: ${fmtInt(km)} km away`;
  if (km < 1) return 'Spot on';
  return `${fmtInt(km)} km off`;
}

export function yearsWords(off: number): string {
  if (off === 0) return 'Right on the date';
  if (off === 1) return '1 year off';
  return `${fmtInt(off)} years off`;
}

export const segText = (segs: readonly Segment[]) => segs.map((s) => s.text).join('');

/** Split a flat (already redacted) string into plain/redacted runs. */
export function splitRedacted(text: string): { text: string; redacted: boolean }[] {
  const re = new RegExp(`${REDACTION_CHAR}+`, 'g');
  const out: { text: string; redacted: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), redacted: false });
    out.push({ text: m[0], redacted: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), redacted: false });
  return out;
}

/** Short stamp for each kind of card. */
export const LEAD_STAMP: Record<LeadKind | 'exhibit', string> = {
  exhibit: 'Exhibit',
  widen: 'Photo',
  tags: 'Tags',
  material: 'Lab report',
  witness: 'Witness',
  maker: "Maker's file",
  filing: 'Filing',
  link: 'Thread',
};
