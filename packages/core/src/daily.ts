import { minutesLeft } from './leads.ts';
import type { Case, GameState, LeadKind, LogEntry, Stats } from './types.ts';

/** Local calendar date as YYYY-MM-DD. */
export function todayLocal(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Same date + same pool version → same case for everyone. */
export function dailyIndex(date: string, poolVersion: string, poolSize: number): number {
  return fnv1a(`rabbithole|${poolVersion}|${date}`) % poolSize;
}

export function randomIndex(poolSize: number, exclude: ReadonlySet<number> = new Set()): number {
  if (exclude.size >= poolSize) return Math.floor(Math.random() * poolSize);
  for (;;) {
    const i = Math.floor(Math.random() * poolSize);
    if (!exclude.has(i)) return i;
  }
}

const dayBefore = (date: string) => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return todayLocal(d);
};

/** Recompute stats from the log (finished games only). */
export function computeStats(log: readonly LogEntry[], today: string): Stats {
  const done = log.filter((e) => e.state.phase === 'revealed' && e.state.score);
  const scores = done.map((e) => e.state.score!.total);
  const dailyDates = new Set(
    done.filter((e) => e.state.mode === 'daily' && e.state.date).map((e) => e.state.date!),
  );
  const sorted = [...dailyDates].sort();
  let best = 0;
  let run = 0;
  let prev: string | undefined;
  for (const d of sorted) {
    run = prev && dayBefore(d) === prev ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  // Current streak: counts back from today (or yesterday, if today isn't played yet).
  let cur = 0;
  let day = dailyDates.has(today) ? today : dayBefore(today);
  while (dailyDates.has(day)) {
    cur++;
    day = dayBefore(day);
  }
  const last = sorted.at(-1);
  return {
    played: done.length,
    dailyStreak: cur,
    bestDailyStreak: best,
    ...(last ? { lastDailyDate: last } : {}),
    bestScore: scores.length ? Math.max(...scores) : 0,
    averageScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
  };
}

const LEAD_EMOJI: Record<LeadKind | 'exhibit', string> = {
  exhibit: '🖼️',
  widen: '🔍',
  tags: '🏷️',
  material: '🧪',
  witness: '🗣️',
  maker: '🎨',
  filing: '🗄️',
  link: '🕳️',
};

/** Spoiler-free result text for the share sheet / clipboard. */
export function shareText(kase: Case, s: GameState, url?: string): string {
  const sc = s.score;
  if (!sc) return '';
  const head = s.mode === 'daily' && s.date ? `Rabbit Hole · Daily ${s.date}` : 'Rabbit Hole · Open case';
  const trail = s.cards
    .slice(1)
    .map((c) => LEAD_EMOJI[c.lead])
    .join('');
  const widen = '🔍'.repeat(s.widenStep);
  const makerPart =
    sc.makerCorrect === null ? '' : sc.makerCorrect ? ' · 🎨 maker ✓' : ' · 🎨 maker ✗';
  const lines = [
    head,
    `${sc.total.toLocaleString('en-US')} pts`,
    `📍 ${sc.distanceKm.toLocaleString('en-US')} km off · 🕰️ ${sc.yearsOff === 0 ? 'right era' : `${sc.yearsOff} yrs off`}${makerPart}`,
    `⏱️ ${minutesLeft(s)} min left · trail ${widen}${trail || '—'}`,
  ];
  void kase;
  if (url) lines.push(url);
  return lines.join('\n');
}
