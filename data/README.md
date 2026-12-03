# Rabbit Hole case pipeline

Builds the case pool the web app plays from: `data/out/cases.json` (a `CasePool`, see
`packages/core/src/types.ts`) plus `data/out/report.md` (counts, drop reasons, balance).

## Run

```sh
cd data
uv sync                                   # first time: Python 3.14 + httpx
uv run build_cases.py --limit 50 --out out/sample.json   # quick sample (50 per source)
uv run build_cases.py                     # full build → out/cases.json + out/report.md
cp out/cases.json ../apps/web/public/data/cases.json
```

Flags: `--limit N` (sample), `--out PATH`, `--target N` (max pool size, default 3000),
`--no-wikidata` (Met highlights only).

Every HTTP response is cached under `data/cache/` (keyed by URL hash; Wikidata entities under
`cache/entities/`). Re-runs are near-instant and an interrupted build resumes. Delete the cache
(or parts of it) to refresh. The pool `version` is `YYYY-MM-DD.N`, bumped per build on the same day.

## Sources

| source | what | image |
|---|---|---|
| Met highlights | `v1.1/search?isHighlight=true` (~2,079), public-domain only | images.metmuseum.org |
| Met (famous) | Met objects that Wikidata lists (P3634) among the famous works below, incl. Modern & Contemporary | images.metmuseum.org |
| Wikidata | paintings (≥8 sitelinks), sculpture (≥6), prints/posters/photos/drawings (≥4, and ≥3 for woodblock/engraving/photo prints), frescoes/tapestries/mosaics (≥6), all with P18; inception ≤ 1930 | Wikimedia Commons `Special:FilePath` |
| AIC | `is_boosted` + public-domain works, matched to Wikidata (P4610) for the image | Commons (AIC's IIIF server returns 403 to hotlinks) |

Wikimedia APIs allow ~200 req/min for clients with a compliant User-Agent (it must contain a
URL; a bare "contact via ..." UA is treated as unidentified and gets 10 req/min). The fetcher
paces Wikimedia to ~2.8 req/s, 3 in flight. AIC's Cloudflare rejects UAs containing URLs, so AIC
requests get a plain UA plus the `AIC-User-Agent` header. A cold full build takes ~1.5 h; a cached
rebuild ~3 min. `out/dropped_examples.txt` lists examples per drop reason.

WDQS (SPARQL) is rate-limited to ~1 request/minute for scripts, so the fetcher waits ~62 s
between SPARQL calls; there are only five and they are cached.

## How a case is made

1. **Place** (in order): Met city → AIC place of origin → Wikidata location of creation (P1071)
   → Met country (+ region/subregion inside it) → culture (curated table of ancient cultures in
   `gazetteer.py`, else demonym → country) → creator's work location (P937, only if unambiguous
   for the date) → country of origin (P495) → artist nationality → citizenship (P27, historical
   states mapped to the present-day country) → birthplace (P19). Unresolved → dropped.
2. **Years** from Met begin/end dates, AIC date_start/end, or Wikidata inception (P571 with
   earliest/latest qualifiers; decade/century precision widens the range).
3. **Redactions**: maker name, aliases and name parts; culture/period/dynasty; every place
   string, the resolved places' Wikidata labels/aliases/demonyms; the present-day country's
   names and demonyms (+ common forms from `gazetteer.COUNTRY_EXTRA_NAMES`); title words that
   Wikidata says are places or named people; place words inside movement names
   ("Hudson River School" → "Hudson River").
4. **Leads**: tags (Met tags or Wikidata "depicts"), medium + technique article, department /
   holding collection, maker's Wikipedia intro, up to 5 Wikidata facts. Cases with < 3 leads drop.
5. **Balance**: max 4 works per maker (5 for 1860–1930 works), 20 per movement, ~400 per
   region×era cell (Europe 1800+ 620, Europe 1000–1499 320), paintings ≤ 80% of a cell; ranked by
   popularity (Wikipedia sitelinks), Met highlights get a small bonus. Civic statues/monuments
   with < 25 sitelinks are skipped.

`out/debug.json` (not shipped) lists, per case, how the place was resolved and which title
words were redacted.
