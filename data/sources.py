"""Source adapters: Met, Art Institute of Chicago, Wikidata/Commons → normalised `Raw` dicts.

A Raw is the source-agnostic input to the case builder (build_cases.py). Keys:
  source, objectId, id, title, dateText, yearBegin, yearEnd, imgSmall, imgFull,
  classification, genre, objectName, medium, department, credit, url,
  tags [ {term, qid?, wiki?} ], makerName, makerQid, objectQid, popularity, movement,
  culture, period, dynasty, hints {city, country, region, subregion, nationality, placeText,
  locQids, originQids}
"""

from __future__ import annotations

import asyncio
import re
from urllib.parse import quote, urlencode

import sparql
from fetch import Fetcher
from wd import WD, wd_time_year

MET_SEARCH = "https://collectionapi.metmuseum.org/public/collection/v1.1/search?isHighlight=true&hasImages=true&q=*&limit=100&offset={}"
MET_OBJECT = "https://collectionapi.metmuseum.org/public/collection/v1/objects/{}"
AIC_SEARCH = "https://api.artic.edu/api/v1/artworks/search"
AIC_FIELDS = (
    "id,title,artist_display,artist_title,date_start,date_end,date_display,place_of_origin,"
    "medium_display,classification_title,department_title,style_title,subject_titles,"
    "term_titles,image_id,credit_line,is_public_domain"
)
COMMONS_FP = "https://commons.wikimedia.org/wiki/Special:FilePath/"

WD_TYPE_GENRE = {
    "Q3305213": "Painting", "Q860861": "Sculpture", "Q179700": "Sculpture",
    "Q245117": "Relief sculpture", "Q11060274": "Print", "Q18218093": "Print",
    "Q15123870": "Print", "Q429785": "Poster", "Q125191": "Photograph", "Q93184": "Drawing",
    "Q134194": "Fresco", "Q22669139": "Fresco", "Q184296": "Tapestry", "Q133067": "Mosaic",
    "Q1278452": "Painting", "Q28913685": "Print", "Q18219090": "Print", "Q11835431": "Print",
    "Q56055236": "Photograph",
}
ANONYMOUS_QIDS = {"Q4233718", "Q3352593", "Q19595382"}  # anonymous, anonymous master, unknown


def qid_of(url: str | None) -> str | None:
    if not url:
        return None
    m = re.search(r"(Q\d+)", url)
    return m.group(1) if m else None


def commons_urls(filename: str) -> tuple[str, str]:
    fn = quote(filename.replace(" ", "_"), safe="")
    small = f"{COMMONS_FP}{fn}?width=1280"
    ext = filename.rsplit(".", 1)[-1].lower()
    full = f"{COMMONS_FP}{fn}" if ext in ("jpg", "jpeg", "png", "gif", "webp") else f"{COMMONS_FP}{fn}?width=3000"
    return small, full


# ───────────────────────────── Met ─────────────────────────────

async def met_highlight_ids(f: Fetcher) -> list[int]:
    first = await f.json(MET_SEARCH.format(0))
    if not first:
        raise SystemExit("Met search failed")
    total = first["total"]
    ids = list(first["objectIDs"])
    pages = await asyncio.gather(*(f.json(MET_SEARCH.format(o)) for o in range(100, total, 100)))
    for p in pages:
        ids += (p or {}).get("objectIDs", []) or []
    seen, out = set(), []
    for i in ids:
        if i not in seen:
            seen.add(i)
            out.append(i)
    return out


def met_raw(o: dict) -> dict:
    tags = []
    for t in o.get("tags") or []:
        if t.get("term"):
            tags.append({"term": t["term"], "qid": qid_of(t.get("Wikidata_URL"))})
    b, e = o.get("objectBeginDate"), o.get("objectEndDate")
    return {
        "source": "met", "objectId": o["objectID"], "id": f"met-{o['objectID']}",
        "title": o.get("title") or "", "dateText": o.get("objectDate") or "",
        "yearBegin": b, "yearEnd": e,
        "imgSmall": o.get("primaryImageSmall"), "imgFull": o.get("primaryImage") or o.get("primaryImageSmall"),
        "classification": o.get("classification") or "", "genre": None,
        "objectName": o.get("objectName") or "", "medium": o.get("medium") or "",
        "department": o.get("department") or "",
        "credit": "The Met, " + (o.get("creditLine") or "").strip(),
        "url": o.get("objectURL") or f"https://www.metmuseum.org/art/collection/search/{o['objectID']}",
        "tags": tags,
        "makerName": (o.get("artistDisplayName") or "").strip(),
        "makerQid": qid_of(o.get("artistWikidata_URL")),
        "objectQid": qid_of(o.get("objectWikidata_URL")),
        "popularity": 0, "movement": None,
        "culture": o.get("culture") or "", "period": o.get("period") or "",
        "dynasty": o.get("dynasty") or "",
        "hints": {
            "city": o.get("city") or "", "country": o.get("country") or "",
            "region": o.get("region") or "", "subregion": o.get("subregion") or "",
            "state": o.get("state") or "",
            "nationality": o.get("artistNationality") or "",
        },
        "isHighlight": bool(o.get("isHighlight")),
    }


def met_ok(o: dict | None) -> str | None:
    """None if usable, else a drop reason."""
    if not o:
        return "met: object fetch failed"
    if not o.get("isPublicDomain"):
        return "met: not public domain"
    if not o.get("primaryImageSmall"):
        return "met: no image"
    return None


# ───────────────────────────── AIC ─────────────────────────────

def aic_search_url(page: int) -> str:
    q = {
        "query[bool][must][0][term][is_public_domain]": "true",
        "query[bool][must][1][term][is_boosted]": "true",
        "fields": AIC_FIELDS, "limit": "100", "page": str(page),
    }
    return AIC_SEARCH + "?" + urlencode(q)


async def aic_boosted(f: Fetcher) -> list[dict]:
    first = await f.json(aic_search_url(1))
    if not first:
        return []
    out = list(first.get("data") or [])
    pages = first.get("pagination", {}).get("total_pages", 1)
    rest = await asyncio.gather(*(f.json(aic_search_url(p)) for p in range(2, pages + 1)))
    for r in rest:
        out += (r or {}).get("data") or []
    return out


async def aic_object(f: Fetcher, aic_id) -> dict | None:
    url = f"https://api.artic.edu/api/v1/artworks/{aic_id}?" + urlencode({"fields": AIC_FIELDS})
    body = await f.json(url)
    return (body or {}).get("data")


# ───────────────────────────── Wikidata ─────────────────────────────

async def wikidata_candidates(f: Fetcher) -> dict[str, tuple[int, str]]:
    """QID → (sitelinks, P31 type) from the WDQS queries (rate-limited; cached)."""
    out: dict[str, tuple[int, str]] = {}
    for _name, classes, min_sl in sparql.WORK_QUERIES:
        body = await f.json(sparql.work_query_url(classes, min_sl))
        for q, sl, t in sparql.parse_items(body):
            if q not in out or sl > out[q][0]:
                out[q] = (sl, t)
    return out


async def aic_to_wikidata(f: Fetcher, aic_ids: list[int]) -> dict[int, str]:
    if not aic_ids:
        return {}
    body = await f.json(sparql.aic_lookup_url(aic_ids))
    out = {}
    for b in ((body or {}).get("results") or {}).get("bindings", []):
        try:
            out[int(b["aic"]["value"])] = b["item"]["value"].rsplit("/", 1)[-1]
        except (KeyError, ValueError):
            pass
    return out


def wd_years(ent: dict) -> tuple[int, int, str] | None:
    """Inception (P571) → (begin, end, dateText)."""
    for s in WD.stmts(ent, "P571"):
        t = wd_time_year(s.get("v"))
        if not t:
            continue
        y, prec, _ = t
        q = s.get("q") or {}
        if prec >= 9:
            b = e = y
        elif prec == 8:
            b, e = y, y + 9
        elif prec == 7:
            b = (y - 1) // 100 * 100 + 1
            e = (y // 100) * 100 + 100 if y % 100 else y
            b = min(b, e - 99)
        else:
            b, e = y - 500, y + 500
        ex = wd_time_year(q.get("P1319"))
        lx = wd_time_year(q.get("P1326"))
        if ex:
            b = ex[0]
        if lx:
            e = lx[0]
        if b > e:
            b, e = e, b
        text = fmt_years(y, prec, b, e, bool(ex or lx))
        return b, e, text
    return None


def _y(y: int) -> str:
    return f"{-y} BCE" if y < 0 else str(y)


def _ordinal(n: int) -> str:
    suf = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suf}"


def fmt_years(y: int, prec: int, b: int, e: int, ranged: bool) -> str:
    if ranged and b != e:
        if b < 0 and e < 0:
            return f"{-b}–{-e} BCE"
        return f"{_y(b)}–{_y(e)}"
    if prec >= 9:
        return _y(y)
    if prec == 8:
        return f"{y}s" if y >= 0 else f"{-y}s BCE"
    if prec == 7:
        c = (abs(y) - 1) // 100 + 1
        return f"{_ordinal(c)} century" + (" BCE" if y < 0 else "")
    return f"ca. {_y(y)}"
