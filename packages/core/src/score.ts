import { distanceKm } from './geo.ts';
import { CLOCK_MINUTES, MAKER_BONUS } from './rules.ts';
import type { Case, Guess, Score } from './types.ts';

const TOLERANCE_KM = { city: 150, country: 400, region: 800 } as const;

export function whereScore(km: number, precision: keyof typeof TOLERANCE_KM): number {
  const tol = TOLERANCE_KM[precision];
  if (km <= tol) return 5000;
  return Math.round(5000 * Math.exp(-(km - tol) / 1500));
}

/** Years outside [begin, end]; 0 when inside. */
export function yearsOff(year: number, begin: number, end: number): number {
  if (year < begin) return begin - year;
  if (year > end) return year - end;
  return 0;
}

/** Older objects are judged more gently: 50 years off matters less for 1500 BCE than for 1850. */
export function whenScore(off: number, begin: number, end: number): number {
  if (off === 0) return 5000;
  const mid = (begin + end) / 2;
  const scale = 3 * Math.max(25, 25 + 0.04 * (2025 - mid));
  return Math.round(5000 * Math.exp(-off / scale));
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function lev(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length]!;
}

/** Full name/alias within a small edit distance, or a matching surname (≥4 letters). */
export function makerMatches(guess: string, names: readonly string[]): boolean {
  const g = norm(guess);
  if (g.length < 3) return false;
  for (const n of names.map(norm).filter(Boolean)) {
    if (lev(g, n) <= Math.max(1, Math.floor(n.length / 8))) return true;
    const last = n.split(' ').at(-1)!;
    if (last.length >= 4 && (g === last || g.split(' ').at(-1) === last)) return true;
  }
  return false;
}

export function score(kase: Case, guess: Guess, elapsed: number): Score {
  const { place, yearBegin, yearEnd, maker } = kase.answer;
  const km = distanceKm(guess.lat, guess.lon, place.lat, place.lon);
  const off = yearsOff(guess.year, yearBegin, yearEnd);
  const where = whereScore(km, place.precision);
  const when = whenScore(off, yearBegin, yearEnd);
  const makerCorrect =
    maker == null ? null : !!guess.maker && makerMatches(guess.maker, [maker.name, ...maker.aliases]);
  const makerPts = makerCorrect ? MAKER_BONUS : 0;
  const left = Math.max(0, CLOCK_MINUTES - elapsed);
  const clockMultiplier = 1 + left / 120;
  return {
    where,
    when,
    maker: makerPts,
    clockMultiplier,
    total: Math.round((where + when + makerPts) * clockMultiplier),
    distanceKm: Math.round(km),
    yearsOff: off,
    makerCorrect,
  };
}
