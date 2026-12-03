import type { Segment, WikiTitle } from './types.ts';

export const REDACTION_CHAR = '█';

/** Lowercase, strip diacritics. Returns folded text plus a map folded-index → original-index. */
function fold(text: string): { folded: string; map: number[] } {
  let folded = '';
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const f = text[i]!.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (let j = 0; j < f.length; j++) map.push(i);
    folded += f;
  }
  map.push(text.length);
  return { folded, map };
}

const foldTerm = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface Redactor {
  /** Split text into plain and redacted segments. */
  segments(text: string): Segment[];
  /** Redact a single string into a flat string (for titles/labels). */
  text(text: string): string;
  /** True when the text contains a redaction term. */
  leaks(text: string): boolean;
  /** Redact a linked run: text is split; the link is dropped if the target itself leaks. */
  link(text: string, target: WikiTitle): Segment[];
}

/**
 * Build a redactor for a case's terms. Matching is whole-word, case- and
 * diacritic-insensitive, and also catches plurals and possessives
 * ("Egyptians", "Hokusai's").
 */
export function makeRedactor(terms: readonly string[]): Redactor {
  const folded = [...new Set(terms.map(foldTerm).filter((t) => t.length >= 2))].sort(
    (a, b) => b.length - a.length,
  );
  const re =
    folded.length === 0
      ? null
      : new RegExp(
          `(?<![\\p{L}\\p{N}])(?:${folded.map(escape).join('|')})(?:e?s|['’]s|['’])?(?![\\p{L}\\p{N}])`,
          'gu',
        );

  function segments(text: string): Segment[] {
    if (!re || !text) return text ? [{ text }] : [];
    const { folded: f, map } = fold(text);
    const out: Segment[] = [];
    let last = 0;
    for (const m of f.matchAll(re)) {
      const start = map[m.index]!;
      const end = map[m.index + m[0].length]!;
      if (start > last) out.push({ text: text.slice(last, start) });
      out.push({ text: REDACTION_CHAR.repeat(Math.max(3, end - start)), redacted: true });
      last = end;
    }
    if (last < text.length) out.push({ text: text.slice(last) });
    return out;
  }

  const leaks = (text: string) => {
    if (!re || !text) return false;
    re.lastIndex = 0;
    const hit = re.test(fold(text).folded);
    re.lastIndex = 0;
    return hit;
  };

  return {
    segments,
    leaks,
    text: (t) => segments(t).map((s) => s.text).join(''),
    link(text, target) {
      const segs = segments(text);
      if (leaks(target.replace(/_/g, ' '))) return segs;
      return segs.map((s) => (s.redacted ? s : { ...s, link: target }));
    },
  };
}
