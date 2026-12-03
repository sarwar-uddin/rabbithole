// Shared contracts for Rabbit Hole.
//
// - `CasePool` / `Case` describe data/out/cases.json, written by the Python pipeline
//   (data/build_cases.py). Change these and the pipeline together.
// - `GameState` / `Intent` describe the pure game engine (reduce.ts).
// - Everything below `Case` that the UI reads is ALREADY REDACTED, except `Case.answer`,
//   which the UI may only show on the reveal screen.

// ───────────────────────────── Case pool (pipeline output) ─────────────────────────────

export interface CasePool {
  /** Bumped whenever the pool changes; the daily picker is keyed on it. e.g. "2026-12-03.1" */
  version: string;
  /** ISO timestamp of the build. */
  built: string;
  cases: Case[];
}

export type CaseSource = 'met' | 'aic' | 'cma' | 'wikidata';

export type PlacePrecision = 'city' | 'country' | 'region';

export interface Place {
  /** Human label shown on reveal, e.g. "Saint-Rémy-de-Provence, France" or "Edo-period Japan". */
  label: string;
  lat: number;
  lon: number;
  precision: PlacePrecision;
}

export interface Answer {
  /** The object's real title. */
  title: string;
  /** Display date as the museum writes it, e.g. "ca. 1830–32". */
  dateText: string;
  /** Inclusive range, astronomical-ish years: negative = BCE (−1294 = 1294 BCE). */
  yearBegin: number;
  yearEnd: number;
  place: Place;
  /** Present only when the maker is known by name. */
  maker?: { name: string; aliases: string[]; wikidata?: string };
  culture?: string;
  period?: string;
  /** Art movement / school, e.g. "Impressionism". Shown on reveal (and may appear as a witness clue). */
  movement?: string;
  /** Broad kind, e.g. "Painting", "Photograph", "Poster", "Sculpture". */
  genre?: string;
  /** Link to the object on the museum site (or Wikidata/Wikipedia page). */
  url: string;
  /** Credit line for the reveal, e.g. "The Met, H. O. Havemeyer Collection". */
  credit: string;
}

/** A Wikipedia article reference (English Wikipedia page title, e.g. "Woodblock_printing"). */
export type WikiTitle = string;

/** Leads the pipeline pre-bakes so a case plays even if live APIs are down. Raw (unredacted). */
export interface BakedLeads {
  /** Museum subject tags, each optionally mapped to a Wikipedia article. */
  tags?: { term: string; wiki?: WikiTitle }[];
  /** The medium line ("Woodblock print; ink and color on paper") + the best technique article. */
  medium?: { text: string; wiki?: WikiTitle };
  /** Museum department, e.g. "Asian Art" (or, for Wikidata cases, the holding collection / museum). */
  department?: string;
  /** Maker's Wikipedia article and a baked plain-text intro (fallback if live fetch fails). */
  maker?: { wiki?: WikiTitle; extract?: string };
  /** Short facts about the object from Wikidata (depicts, genre, material…). */
  witness?: { label: string; value: string }[];
}

export interface Case {
  /** Stable id, e.g. "met-39799". */
  id: string;
  /** Where the object comes from. 'wikidata' = famous work found via Wikidata, image from Wikimedia Commons. */
  source: CaseSource;
  /** Id in that source (Met/AIC/CMA object id, or Wikidata Q-id). */
  objectId: number | string;
  image: {
    /** ~1000px web image (images.metmuseum.org …/web-large/…). */
    small: string;
    /** Original, used on reveal / zoom. */
    full: string;
    /** Where the opening crop centres, 0..1 of width/height. Default 0.5/0.5. */
    focus?: { x: number; y: number };
  };
  /** Shown from the start, e.g. "Prints", "Sculpture". Already safe (pipeline checks). */
  classification: string;
  answer: Answer;
  leads: BakedLeads;
  /**
   * Terms that must never be shown before reveal: maker name parts, culture, country,
   * demonyms, city, region, period, dynasty, title words that give it away, place aliases.
   */
  redactions: string[];
  /** 1 (easy) .. 5 (hard), pipeline's estimate. Optional. */
  difficulty?: number;
  /** Rough fame, e.g. Wikipedia sitelink count. Optional; used for balancing. */
  popularity?: number;
}

// ───────────────────────────── Leads & cards ─────────────────────────────

export type LeadKind =
  | 'widen' //    zoom the exhibit photo out one step (repeatable up to WIDEN_STEPS)
  | 'tags' //     subject tags card
  | 'material' // lab report: medium text + technique article
  | 'witness' //  Wikidata facts
  | 'maker' //    maker's Wikipedia intro, name redacted
  | 'filing' //   department
  | 'link'; //    follow a link inside an article (repeatable)

/** A run of text, optionally a followable link. Text is already redacted. */
export interface Segment {
  text: string;
  /** Wikipedia title to follow. Absent when not a link, or when the link would give the answer away. */
  link?: WikiTitle;
  /** True when this segment was (partly) redacted; UI renders ████ styling. */
  redacted?: boolean;
}

export type CardContent =
  | { kind: 'exhibit'; widenStep: number } // the photo; image comes from Case.image
  | { kind: 'article'; heading: string; paragraphs: Segment[][] }
  | { kind: 'facts'; heading: string; facts: { label: string; value: Segment[] }[] }
  | { kind: 'tags'; tags: { label: Segment[]; link?: WikiTitle }[] }
  | { kind: 'filing'; department: Segment[] };

export type CardStatus = 'loading' | 'ready' | 'error';

export interface Card {
  /** "c0", "c1", … in opening order. c0 is always the exhibit. */
  id: string;
  parentId: string | null;
  lead: LeadKind | 'exhibit';
  /** Short label for the card header / trail strip, already redacted. */
  title: string;
  status: CardStatus;
  content?: CardContent;
  error?: string;
  /** For 'link' cards: the Wikipedia title followed. */
  target?: WikiTitle;
  /** Clock minute (elapsed) at which it was opened. */
  openedAt: number;
  /** Minutes this card cost (refunded if its content fails to load). */
  cost: number;
  /** Board position (React Flow coordinates). Set by the UI layout; the engine just stores it. */
  pos?: { x: number; y: number };
}

// ───────────────────────────── Game ─────────────────────────────

export type Mode = 'daily' | 'open';
export type Phase = 'investigating' | 'accusing' | 'revealed';

export interface Guess {
  lat: number;
  lon: number;
  year: number;
  /** Optional maker guess (free text). */
  maker?: string;
}

export interface Score {
  where: number; //  0..5000
  when: number; //   0..5000
  maker: number; //  0 or MAKER_BONUS
  clockMultiplier: number; // 1 .. 1.5
  total: number; //  round((where + when + maker) * clockMultiplier)
  distanceKm: number;
  yearsOff: number; // 0 when inside [yearBegin, yearEnd]
  makerCorrect: boolean | null; // null = case has no known maker
}

export interface GameState {
  caseId: string;
  mode: Mode;
  /** YYYY-MM-DD for daily cases. */
  date?: string;
  poolVersion: string;
  phase: Phase;
  /** Minutes elapsed; clock budget is CLOCK_MINUTES. */
  elapsed: number;
  cards: Card[];
  widenStep: number;
  guess?: Guess;
  score?: Score;
  startedAt: string; // ISO
  finishedAt?: string; // ISO
}

/** Everything that can happen to a game. reduce(state, intent, case) → state. */
export type Intent =
  /** Open a non-link lead. parentId defaults to "c0". Ignored if unavailable/unaffordable. */
  | { type: 'openLead'; lead: Exclude<LeadKind, 'link' | 'widen'>; parentId?: string }
  | { type: 'widen' }
  /** Follow a link from a card. `title` is the (redacted) link text for the card label. */
  | { type: 'followLink'; fromCardId: string; target: WikiTitle; title: string }
  /** Async content arrived (data layer has already redacted it). */
  | { type: 'contentLoaded'; cardId: string; content: CardContent }
  /** Fetch failed: card → error, minutes refunded. */
  | { type: 'contentFailed'; cardId: string; error: string }
  | { type: 'moveCard'; cardId: string; pos: { x: number; y: number } }
  | { type: 'beginAccuse' }
  | { type: 'cancelAccuse' } // ignored when the clock has run out
  | { type: 'accuse'; guess: Guess; now: string };

// ───────────────────────────── Persistence ─────────────────────────────

/** One finished (or in-progress) case in the player's log. */
export interface LogEntry {
  state: GameState;
  /** Copied from the case for display without loading the pool. Only for finished games. */
  summary?: { title: string; image: string; placeLabel: string; dateText: string };
}

export interface Stats {
  played: number;
  dailyStreak: number;
  bestDailyStreak: number;
  lastDailyDate?: string;
  bestScore: number;
  averageScore: number;
}
