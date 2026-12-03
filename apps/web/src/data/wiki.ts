// Fetch the intro of an English Wikipedia article as paragraphs of text runs + links.
import type { RawRun } from '@rabbithole/core';
import { queryClient } from './query.ts';

export interface WikiIntro {
  title: string;
  paragraphs: RawRun[][];
}

const API = 'https://en.wikipedia.org/w/api.php';
const MAX_PARAGRAPHS = 3;
const MAX_CHARS = 1400;

function runsFromParagraph(p: Element): RawRun[] {
  const runs: RawRun[] = [];
  const push = (text: string, link?: string) => {
    if (!text) return;
    const prev = runs.at(-1);
    if (prev && !prev.link && !link) prev.text += text;
    else runs.push(link ? { text, link } : { text });
  };
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        push(child.textContent ?? '');
      } else if (child instanceof Element) {
        if (child.matches('sup, .reference, .mw-ref, style, .noprint, .mw-editsection, #coordinates')) continue;
        if (child.tagName === 'A') {
          const href = child.getAttribute('href') ?? '';
          const m = /^\/wiki\/([^?#]+)/.exec(href);
          const title = m ? decodeURIComponent(m[1]!) : '';
          // Skip namespaced pages (File:, Help:…).
          push(child.textContent ?? '', title && !title.includes(':') ? title : undefined);
        } else {
          walk(child);
        }
      }
    }
  };
  walk(p);
  return runs.map((r) => ({ ...r, text: r.text.replace(/\s+/g, ' ') }));
}

async function fetchIntro(title: string): Promise<WikiIntro> {
  const url = new URL(API);
  url.search = new URLSearchParams({
    action: 'parse',
    page: title.replace(/_/g, ' '),
    prop: 'text',
    section: '0',
    redirects: '1',
    disableeditsection: '1',
    format: 'json',
    formatversion: '2',
    origin: '*',
  }).toString();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Archive unreachable (${res.status}).`);
  const json = (await res.json()) as { parse?: { title: string; text: string }; error?: { info: string } };
  if (!json.parse) throw new Error(json.error?.info ?? 'No such file in the archive.');
  const doc = new DOMParser().parseFromString(json.parse.text, 'text/html');
  const paragraphs: RawRun[][] = [];
  let chars = 0;
  for (const p of doc.querySelectorAll('.mw-parser-output > p')) {
    if (p.classList.contains('mw-empty-elt')) continue;
    const runs = runsFromParagraph(p);
    const len = runs.reduce((n, r) => n + r.text.length, 0);
    if (len < 20) continue;
    paragraphs.push(runs);
    chars += len;
    if (paragraphs.length >= MAX_PARAGRAPHS || chars >= MAX_CHARS) break;
  }
  if (paragraphs.length === 0) throw new Error('The file is empty.');
  return { title: json.parse.title, paragraphs };
}

/** Cached: opening the same article twice (or in another case) costs no network. */
export function wikiIntro(title: string): Promise<WikiIntro> {
  return queryClient.fetchQuery({ queryKey: ['wiki-intro', title], queryFn: () => fetchIntro(title) });
}
