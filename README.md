# Rabbit Hole

A detective game played on real museum objects. You get a close crop of an artwork or artefact
and 60 minutes on the clock. Open leads (a wider photo, the lab report, witness statements,
the maker's file, the filing cabinet) and follow linked articles down the rabbit hole. Every
word that would give the answer away is redacted. Then pin **where** it came from on the map and
**when** on the timeline.

**Play:** https://sarwaruddin.com/rabbithole/

- Daily case, the same for everyone, plus endless open cases
- ~2,300 cases: Met highlights and famous works across movements and eras (public domain, up to 1930)
- No accounts, no tracking: your case log stays in your browser

## Development

Needs [mise](https://mise.jdx.dev) (pins Bun) or Bun 1.4.

```sh
bun install
bun run dev        # http://127.0.0.1:5190/rabbithole/
bun run check      # typecheck + lint + tests
bun run build
```

- `packages/core`: the game engine in pure TypeScript: rules, redaction, scoring, daily case (tested)
- `apps/web`: React 19 + Vite app (React Flow board, d3-geo map, TanStack Router/Query, Zustand, Tailwind)
- `data/`: Python pipeline that builds the case pool (`apps/web/public/data/cases.json`); see [data/README.md](data/README.md)

## Credits

Objects and images: [The Metropolitan Museum of Art Open Access](https://www.metmuseum.org/hubs/open-access),
the [Art Institute of Chicago API](https://api.artic.edu/docs/), [Wikidata](https://www.wikidata.org) and
[Wikimedia Commons](https://commons.wikimedia.org). Article text from Wikipedia (CC BY-SA 4.0), fetched live.
Not affiliated with any of these institutions.

## License

AGPL-3.0-or-later.
