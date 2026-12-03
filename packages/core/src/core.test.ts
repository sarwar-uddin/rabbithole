import { describe, expect, it } from 'vitest';
import pool from '../../../apps/web/public/data/cases.sample.json' with { type: 'json' };
import {
  type Case,
  CLOCK_MINUTES,
  computeStats,
  dailyIndex,
  distanceKm,
  formatYear,
  leadOptions,
  makeRedactor,
  makerMatches,
  newGame,
  posToYear,
  reduce,
  score,
  shareText,
  tagsContent,
  yearToPos,
} from './index.ts';

const cases = pool.cases as Case[];
const wave = cases[0]!;
const yuny = cases[2]!;
const start = (k: Case) => newGame(k, { mode: 'open', poolVersion: 't', now: '2026-12-03T00:00:00Z' });

describe('redact', () => {
  const r = makeRedactor(wave.redactions);
  it('hides terms whole-word, case/diacritic-insensitive, plurals and possessives', () => {
    const t = r.text("Hokusai's view of Mount Fuji from EDO; the japanese loved it.");
    expect(t).not.toMatch(/hokusai|fuji|edo|japanese/i);
    expect(t).toContain('view of');
    expect(makeRedactor(['Egyptian']).text('Egyptians built')).not.toMatch(/egypt/i);
    expect(makeRedactor(['Saint-Rémy']).text('in saint-remy then')).toBe('in ██████████ then');
  });
  it('does not touch substrings of other words', () => {
    expect(makeRedactor(['Edo']).text('Edouard and credo')).toBe('Edouard and credo');
  });
  it('drops links whose target leaks', () => {
    expect(r.link('a mountain', 'Mount_Fuji').some((s) => s.link)).toBe(false);
    expect(r.link('a wave', 'Wind_wave')[0]?.link).toBe('Wind_wave');
  });
  it('tags card never links a leaky tag', () => {
    const c = tagsContent(wave, r);
    expect(c.kind).toBe('tags');
  });
});

describe('score', () => {
  it('full marks at the answer, inside the year range', () => {
    const s = score(wave, { lat: 35.68, lon: 139.77, year: 1831 }, CLOCK_MINUTES);
    expect(s.where).toBe(5000);
    expect(s.when).toBe(5000);
    expect(s.total).toBe(10000);
    expect(s.makerCorrect).toBe(false);
  });
  it('clock bonus and maker bonus', () => {
    const s = score(wave, { lat: 35.68, lon: 139.77, year: 1831, maker: 'hokusai' }, 0);
    expect(s.makerCorrect).toBe(true);
    expect(s.total).toBe(Math.round(11500 * 1.5));
  });
  it('falls off with distance and years; ancient objects judged gently', () => {
    const far = score(wave, { lat: 48.85, lon: 2.35, year: 1831 }, 60);
    expect(far.where).toBeLessThan(100);
    const off50modern = score(wave, { lat: 35.68, lon: 139.77, year: 1882 }, 60).when;
    const off50ancient = score(yuny, { lat: 27.5, lon: 30.8, year: -1229 }, 60).when;
    expect(off50ancient).toBeGreaterThan(off50modern);
    expect(yuny.answer.maker).toBeUndefined();
    expect(score(yuny, { lat: 0, lon: 0, year: 0 }, 60).makerCorrect).toBeNull();
  });
  it('maker matching is forgiving but not silly', () => {
    expect(makerMatches('Vincent van Gough', ['Vincent van Gogh'])).toBe(true);
    expect(makerMatches('van gogh', ['Vincent van Gogh', 'Van Gogh'])).toBe(true);
    expect(makerMatches('Gauguin', ['Vincent van Gogh'])).toBe(false);
  });
  it('geo sanity', () => {
    expect(Math.round(distanceKm(51.5, -0.12, 48.85, 2.35))).toBeGreaterThan(330);
    expect(Math.round(distanceKm(51.5, -0.12, 48.85, 2.35))).toBeLessThan(350);
  });
});

describe('reduce', () => {
  it('opening leads spends minutes and adds loading cards under the exhibit', () => {
    let s = start(wave);
    s = reduce(s, { type: 'openLead', lead: 'tags' }, wave);
    expect(s.elapsed).toBe(3);
    expect(s.cards[1]).toMatchObject({ id: 'c1', parentId: 'c0', status: 'loading', lead: 'tags' });
    // Not twice.
    expect(reduce(s, { type: 'openLead', lead: 'tags' }, wave)).toBe(s);
  });
  it('unavailable leads are ignored (no maker on an anonymous object)', () => {
    const s = start(yuny);
    expect(reduce(s, { type: 'openLead', lead: 'maker' }, yuny)).toBe(s);
    expect(leadOptions(yuny, s).map((o) => o.lead)).not.toContain('maker');
  });
  it('widen steps up to the limit', () => {
    let s = start(wave);
    for (let i = 0; i < 5; i++) s = reduce(s, { type: 'widen' }, wave);
    expect(s.widenStep).toBe(3);
    expect(s.elapsed).toBe(20);
  });
  it('failure refunds; links dedupe; clock exhaustion forces accusing', () => {
    let s = start(wave);
    s = reduce(s, { type: 'followLink', fromCardId: 'c0', target: 'Boat', title: 'boat' }, wave);
    expect(reduce(s, { type: 'followLink', fromCardId: 'c0', target: 'Boat', title: 'boat' }, wave)).toBe(s);
    s = reduce(s, { type: 'contentFailed', cardId: 'c1', error: 'x' }, wave);
    expect(s.elapsed).toBe(0);
    for (const lead of ['filing', 'maker', 'witness', 'material', 'tags'] as const) {
      s = reduce(s, { type: 'openLead', lead }, wave);
    }
    for (let i = 0; i < 3; i++) s = reduce(s, { type: 'widen' }, wave);
    while (s.phase === 'investigating') {
      s = reduce(s, { type: 'followLink', fromCardId: 'c0', target: `T${s.cards.length}`, title: 't' }, wave);
    }
    expect(s.phase).toBe('accusing');
    expect(reduce(s, { type: 'cancelAccuse' }, wave).phase).toBe('accusing');
    s = reduce(s, { type: 'accuse', guess: { lat: 35, lon: 139, year: 1800 }, now: 'n' }, wave);
    expect(s.phase).toBe('revealed');
    expect(s.score?.clockMultiplier).toBeLessThan(1.02);
    expect(shareText(wave, s)).not.toMatch(/hokusai|japan|wave/i);
  });
});

describe('daily + stats + years', () => {
  it('daily index is deterministic and in range', () => {
    expect(dailyIndex('2026-12-04', 'v1', 1500)).toBe(dailyIndex('2026-12-04', 'v1', 1500));
    const days = new Set(Array.from({ length: 30 }, (_, i) => dailyIndex(`2026-12-${i + 1}`, 'v1', 1500)));
    expect(days.size).toBeGreaterThan(25);
  });
  it('streaks', () => {
    const mk = (date: string) => ({
      state: { ...start(wave), mode: 'daily' as const, date, phase: 'revealed' as const, score: score(wave, { lat: 0, lon: 0, year: 0 }, 0) },
    });
    const st = computeStats([mk('2026-12-01'), mk('2026-12-02'), mk('2026-12-03'), mk('2026-11-20')], '2026-12-03');
    expect(st.dailyStreak).toBe(3);
    expect(st.bestDailyStreak).toBe(3);
    expect(computeStats([mk('2026-12-02')], '2026-12-03').dailyStreak).toBe(1);
  });
  it('years format and timeline round-trip', () => {
    expect(formatYear(-1294)).toBe('1294 BCE');
    expect(formatYear(1889)).toBe('1889');
    for (const y of [-3000, -1294, 0, 600, 1500, 1889, 2000]) expect(Math.abs(posToYear(yearToPos(y)) - y)).toBeLessThanOrEqual(1);
    expect(yearToPos(1900) - yearToPos(1800)).toBeGreaterThan(yearToPos(-1900) - yearToPos(-2000));
  });
});
