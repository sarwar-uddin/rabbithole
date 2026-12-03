// Pure builders that turn baked case data / fetched raw text into REDACTED CardContent.
// The web data layer fetches, then calls these. UI never sees raw text.
import type { Redactor } from './redact.ts';
import type { Case, CardContent, Segment, WikiTitle } from './types.ts';

/** A fetched paragraph before redaction: plain runs and links. */
export type RawRun = { text: string; link?: WikiTitle };

export function redactRuns(runs: readonly RawRun[], r: Redactor): Segment[] {
  return runs.flatMap((run) => (run.link ? r.link(run.text, run.link) : r.segments(run.text)));
}

export function articleContent(
  heading: string,
  paragraphs: readonly RawRun[][],
  r: Redactor,
): CardContent {
  return { kind: 'article', heading: r.text(heading), paragraphs: paragraphs.map((p) => redactRuns(p, r)) };
}

export function tagsContent(kase: Case, r: Redactor): CardContent {
  return {
    kind: 'tags',
    tags: (kase.leads.tags ?? []).map((t) => {
      const label = r.segments(t.term);
      const linkOk = t.wiki && !r.leaks(t.wiki.replace(/_/g, ' ')) && !label.some((s) => s.redacted);
      return linkOk ? { label, link: t.wiki! } : { label };
    }),
  };
}

export function filingContent(kase: Case, r: Redactor): CardContent {
  return { kind: 'filing', department: r.segments(kase.leads.department ?? '') };
}

export function witnessContent(kase: Case, r: Redactor): CardContent {
  return {
    kind: 'facts',
    heading: 'Witness statement',
    facts: (kase.leads.witness ?? []).map((f) => ({ label: f.label, value: r.segments(f.value) })),
  };
}

/** Lab report = the medium line as a fact, then (optionally) the technique article. */
export function materialContent(
  kase: Case,
  r: Redactor,
  article?: { title: string; paragraphs: readonly RawRun[][] },
): CardContent {
  const medium: RawRun[] = [{ text: kase.leads.medium?.text ?? '' }];
  const paras: RawRun[][] = [medium];
  if (article) {
    paras.push([{ text: `On ${article.title.replace(/_/g, ' ')}:` }], ...article.paragraphs);
  }
  return articleContent('Lab report', paras, r);
}

/** Maker's file from the baked plain extract (fallback when the live fetch fails). */
export function makerFallback(kase: Case, r: Redactor): CardContent {
  return articleContent("Maker's file", [[{ text: kase.leads.maker?.extract ?? 'File is empty.' }]], r);
}
