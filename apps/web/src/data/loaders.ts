import {
  type Card,
  type CardContent,
  type Case,
  type Redactor,
  articleContent,
  filingContent,
  makerFallback,
  materialContent,
  tagsContent,
  witnessContent,
} from '@rabbithole/core';
import { wikiIntro } from './wiki.ts';

/** Produce the (redacted) content for a freshly opened card. Throws → card errors, minutes refunded. */
export async function loadCardContent(kase: Case, card: Card, r: Redactor): Promise<CardContent> {
  switch (card.lead) {
    case 'exhibit':
    case 'widen':
      return { kind: 'exhibit', widenStep: 0 };
    case 'tags':
      return tagsContent(kase, r);
    case 'filing':
      return filingContent(kase, r);
    case 'witness':
      return witnessContent(kase, r);
    case 'material': {
      const wiki = kase.leads.medium?.wiki;
      if (!wiki) return materialContent(kase, r);
      try {
        return materialContent(kase, r, await wikiIntro(wiki));
      } catch {
        return materialContent(kase, r);
      }
    }
    case 'maker': {
      const wiki = kase.leads.maker?.wiki;
      if (!wiki) return makerFallback(kase, r);
      try {
        const intro = await wikiIntro(wiki);
        return articleContent("Maker's file", intro.paragraphs, r);
      } catch {
        return makerFallback(kase, r);
      }
    }
    case 'link': {
      if (!card.target) throw new Error('Nowhere to go.');
      const intro = await wikiIntro(card.target);
      return articleContent(intro.title, intro.paragraphs, r);
    }
  }
}
