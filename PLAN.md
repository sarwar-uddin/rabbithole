# Rabbit Hole: plan and architecture

> You get a close crop of a real museum object. Follow leads down the rabbit hole
> (photos, materials, witnesses, linked articles) before the clock runs out. Then pin
> **where** it came from on a map and **when** on a timeline.

Status: PLAN (2026-12-03). Nothing built yet.

---

## 1. The game

### Core loop
1. **The case opens.** You see an exhibit card with a tight crop of the object's photo, plus
   the object's classification ("Prints", "Sculpture"). The title is redacted. The clock starts at **60 minutes**
   (game time, not real time).
2. **Work the board.** Opening a lead costs clock minutes. Each lead becomes a paper card pinned
   to the case board.
3. **Go down the rabbit hole.** Linked words in any article card can be opened as a new card,
   and a red string connects it to the card it came from. Each hop costs minutes. Words that give the answer away are
   **redacted** (████) everywhere.
4. **Accuse.** Drop a pin on the world map and set a year on the timeline. You can accuse at
   any time; when the clock hits zero you have to.
5. **Reveal.** You see the full photo, the real title, place and date, a line on the map from your pin
   to the real place, your score, and your **trail**: the chain of cards you followed.

### Leads (initial set; costs are tunable)
| Lead | Cost | Source | Gives |
|---|---|---|---|
| Widen the photo (3 steps) | 4 / 6 / 10 | Met image | more of the object |
| Subject tags | 3 | Met `tags` | a card per tag ("Waves", "Boats"), each one a hole you can follow |
| Lab report: material | 5 | Met `medium` + Wikipedia on the technique | "Woodblock printing is…" (redacted) |
| Witness statement | 6 | Wikidata facts on the object (depicts, material, genre) | short facts |
| Maker's file | 12 | Wikipedia summary of the artist, name redacted | biography (the dates are a big era clue) |
| Filing cabinet | 15 | Met `department` | "Filed under: Asian Art" (expensive because it's strong) |
| Follow a link | 2 | Wikipedia summary of any linked word | the rabbit hole |

Leads that don't exist for a case (no artist, no tags) don't appear.

### Scoring
- **Where:** 5000 points, based on great-circle distance. Full points inside the answer's
  tolerance radius (city 150 km, country 400 km, region 800 km). Points fall off smoothly to 0 at about 6000 km.
- **When:** 5000 points, based on years outside the object's [begin, end] range. Tolerance grows with
  age, so being 50 years off in 1850 counts for more than 50 years off in 1500 BCE.
- **Clock bonus:** ×(1 + minutes left / 120).
- **Maker bonus** (only when the case has a known artist): +1500 if you name them. Fuzzy match,
  with an autocomplete built from the names in the case pool.

### Modes
- **Daily case:** the same for everyone. The case is picked by `hash(date) → index` into the case pool.
  A streak and results are kept on the device, and you get a shareable result string (emoji grid, through the Android share sheet).
- **Open case:** a random case, as many as you like.
- **Case log:** your past cases, each with its trail, so you can revisit the rabbit holes.

---

## 2. Data

### Why a build step
Random Met objects are often dull (sherds, buttons, plate fragments) and the fields are uneven.
Some objects have an artist, some only a culture, some only a country. So an **offline
pipeline** builds a curated **case pool**. The browser then fetches only rich content
(Wikipedia/Wikidata) live, for the rabbit hole.

### Sources (all checked 2026-12-03)
- **Met Collection API** (build time; the app only hotlinks images from images.metmuseum.org): `v1.1/search?isHighlight=true&hasImages=true&q=*` returns 2,079 objects;
  `v1/objects/{id}` works. The old v1 search was retired on 2026-10-01; use **v1.1**. CORS `*`.
- **Wikipedia REST:** `/api/rest_v1/page/summary/{title}` and `/page/html` for links. CORS `*`.
- **Wikidata:** `Special:EntityData/{Q}.json`, and `wbsearchentities` to resolve
  culture or country labels to coordinates.
- Not used: AIC and LoC (they serve Cloudflare challenges to scripts) and REST Countries (deprecated).

### Pipeline: `data/build_cases.py` (Python stdlib, polite ~5 req/s, cached on disk)
1. Fetch the highlight IDs, then each object. Keep only objects that are `isPublicDomain` and have `primaryImageSmall`.
2. **Resolve the answer place.** Use `city`/`country` → Wikidata coords; else `culture` → Wikidata;
   else the artist's nationality country (P27) or birthplace (P19). Record `precision`
   (city/country/region) and a human label ("Edo-period Japan").
3. **Resolve the answer date:** `objectBeginDate`/`objectEndDate`, plus the `objectDate` text for the reveal.
4. **Build the redaction list:** artist name parts, culture, country, demonyms, city,
   region, period, dynasty, and the Wikidata labels and aliases of the answer place.
5. **Pre-bake the core leads** (tag list, medium article title, department, artist Wikipedia title,
   Wikidata witness facts) so the daily case still works if an API is having a bad day.
6. **Quality gate:** drop a case if its place can't be resolved or it has fewer than 3 leads. Also flag
   "too easy" cases (for example, a title that the redaction can't hide).
7. Write `data/out/cases.json` (about 1,500 cases, roughly 1 MB gzipped) and a `report.md`
   (spread of regions and eras) so we can check the pool for balance. Gradle syncs `data/out/` into the APK's assets (same pattern as Aviary). The pool is **versioned**, and the daily picker is keyed on the pool version, so everyone on the same release gets the same daily case.
8. Bake the world map: Natural Earth 110m land + borders → a simplified `world.bin` (lon/lat polylines) for the in-app map.

Later: add the Cleveland Museum of Art open-access API as a second museum.

---

## 3. Architecture (native Android)

Decided 2026-12-03: **native Android**, on the best current stack (not the lean,
hand-rolled setup of Aviary/Weatherglass). It stays F-Droid-clean: no Google Play
Services, no Firebase, no trackers.

### Stack
| Concern | Choice | Why |
|---|---|---|
| Language/build | Kotlin 2.5, AGP 9.x (built-in Kotlin), Gradle version catalog, KSP | current baseline |
| UI | Jetpack Compose (BOM 2026.12), Material 3 (+ Expressive motion), our own theme | |
| Navigation | **Navigation 3** (typed back stack in our own state) | the new Compose-first nav. Fits a game with a briefing → board → accuse → reveal flow |
| Architecture | MVI-ish: immutable `GameState` + `Intent` → pure reducer in `:core`; ViewModels expose `StateFlow` | the engine is testable without Android |
| DI | **Hilt** (KSP) | mature, ViewModel/nav integration. (Metro is the newer option; not worth the risk yet) |
| Network | **Ktor client** (OkHttp engine + HTTP disk cache) + kotlinx.serialization | coroutine-native, KMP-ready |
| Images | **Coil 3** (disk + memory cache, crop/zoom on our own transform) | standard for Compose |
| Storage | **Room** (case log, trails, stats), **DataStore** (settings, streak) | |
| Background | WorkManager: opt-in "daily case is ready" notification | |
| Map | Our own Compose `Canvas`: Equal Earth projection of the baked `world.bin`, pinch/pan, drop pin | offline, no tile server, looks like a case-file map |
| Board | Compose infinite canvas: pan/zoom via `graphicsLayer`, draggable cards, red string drawn in `drawBehind` | |
| Tests | JUnit + kotlinx-coroutines-test + Turbine (`:core`, `:data`), Compose UI tests, Roborazzi screenshot tests (local regression only) | |
| Quality | Spotless + ktlint, Android Lint, Baseline Profile, R8 | |
| CI | GitHub Actions: build, unit tests, lint, release APK | |
| Ship | Signed APK → GitHub Releases + our F-Droid repo ("Sarwar's Workshop") | |

Versions are pinned to the **latest stable** of each library when we scaffold (alphas only if a feature needs one).

### Modules
```
rabbithole/
  data/                     # offline pipeline (Python): build_cases.py, world map baker, out/
  core/       (Kotlin/JVM)  # pure game engine, no Android: KMP-ready for a future web/desktop
    model/                  #   Case, Lead, Card, Trail, Guess, Score, GameState, Intent
    engine/                 #   reducer, clock, lead availability, scoring, redaction, daily picker
    geo/                    #   great-circle distance, Equal Earth projection
  data-android/ (Android lib)
    pool/                   #   load + parse the bundled cases.json (versioned)
    remote/                 #   Ktor: Wikipedia summary/links, Wikidata facts, Met object
    log/                    #   Room: case log, trails, stats; DataStore: settings/streak
  app/        (Android app)
    ui/theme/               #   palette, type, shapes (paper cards, ink, crimson string)
    ui/briefing/            #   daily/open case entry, case log
    ui/board/               #   case board, cards, string, lead drawer, clock
    ui/photo/               #   exhibit viewer (crop → widen steps)
    ui/accuse/              #   world map + timeline + maker field
    ui/reveal/              #   reveal, trail replay, share
    nav/, di/
```

**Key rules**
- All text that reaches the UI from a case or the web goes through `core`'s `redact()` first, in the
  repository layer. UI code never sees unredacted text, apart from the reveal screen.
- `:core` has **no** Android or Ktor imports. Every game rule lives there and is unit-tested.
- Lead content is fetched lazily and cached per case, so reopening a card is free and works offline.
  The pre-baked leads mean the daily case still plays offline.

### Phone-first board UX
A free-form corkboard is cramped on a phone. So: the board is a pannable, zoomable canvas with
cards that auto-arrange into a tree (a new card lands under its parent, with string attached), and you can drag
them. A **trail strip** at the bottom lists the chain linearly for one-thumb navigation. The clock and the
"Accuse" button stay pinned. On tablets and foldables you get the full board.

---

## 4. Build order

| Milestone | What | Who |
|---|---|---|
| **M0 Contracts** | Gradle scaffold (3 modules, version catalog), `:core` model + engine interfaces, theme tokens | me |
| **M1 Data** | pipeline → a 50-case sample, check it by eye together, then the full pool + `world.bin` | agent A |
| **M2 Engine** | `:core` reducer, clock, scoring, redaction, daily picker, geo + tests | agent B |
| **M3 Remote/storage** | `:data-android`: Ktor sources, pool loader, Room/DataStore | agent C |
| **M4 UI** | board, cards, photo, accuse map/timeline, reveal | agent D (after M0, against fakes) |
| **M5 Integrate** | Hilt wiring, nav, first playable on your phone, tune lead costs by playing | me + you |
| **M6 Polish** | share, daily notification, case log, baseline profile, CI, F-Droid release | me |

Agents own separate modules and directories. Only I run Gradle builds during the parallel phase,
so half-written files don't collide.

---

## 5. Open questions
1. **Answer:** where + when, with maker as a bonus (recommended)? Or where/when/maker all required?
2. **Look:** dark desk, paper index cards, red string, crimson accents? Sample first?
3. **Clock:** game minutes only (recommended, calm), or also real time pressure?
4. **Repo:** private while we build, decide public later?
5. **Later:** global daily stats (would need a small backend such as Supabase); a web version from `:core` via Kotlin Multiplatform.
