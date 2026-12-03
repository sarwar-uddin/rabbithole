"""Build the Rabbit Hole case pool.

    uv run build_cases.py [--limit N] [--out PATH]

Sources: Met highlights (+ Met objects that Wikidata knows as famous), famous works from
Wikidata with Commons images (the popularity spine), and Art Institute of Chicago records
matched to Wikidata (AIC's own image server blocks hotlinking, so images come from Commons).

Writes data/out/cases.json (CasePool, see packages/core/src/types.ts) and data/out/report.md.
"""

from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import json
import random
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import gazetteer as G
import sources as S
from fetch import Fetcher
from wd import COUNTRY_CLASSES, REGION_CLASSES, SETTLEMENT_CLASSES, WD, haversine

HERE = Path(__file__).resolve().parent
OUT_DEFAULT = HERE / "out" / "cases.json"
MAX_INCEPTION = 1930

SHORT_COUNTRY = {
    "People's Republic of China": "China", "United States of America": "United States",
    "Kingdom of the Netherlands": "Netherlands", "Republic of Ireland": "Ireland",
    "Russian Federation": "Russia", "Republic of China": "Taiwan",
    "Democratic Republic of the Congo": "DR Congo", "Kingdom of Denmark": "Denmark",
    "Czechia": "Czech Republic", "Türkiye": "Turkey", "State of Palestine": "Palestine",
    "Kingdom of Italy": "Italy", "Kingdom of France": "France", "Kingdom of Spain": "Spain",
}

GENERIC_WORDS = {
    "the", "and", "art", "arts", "school", "period", "dynasty", "kingdom", "empire", "early",
    "late", "new", "old", "middle", "mid", "upper", "lower", "central", "northern", "southern",
    "eastern", "western", "north", "south", "east", "west", "republic", "state", "states",
    "united", "people's", "of", "region", "valley", "island", "islands", "city", "province",
    "river", "mount", "lake", "great", "holy", "classical", "archaic", "imperial",
    "intermediate", "third", "first", "second", "fourth", "age", "bronze", "iron", "golden",
    "high", "modern", "ancient", "present-day", "probably", "possibly", "style", "court",
    "coast", "delta", "highlands", "lowlands", "plains", "kingdoms", "periods", "dynasties",
    "culture", "cultures", "people", "peoples", "area", "near", "east", "dynastic", "royal",
    "proto", "neo", "late-", "post", "pre", "before", "after", "century", "centuries", "sea",
    "bay", "gulf", "american wing", "federal", "colonial", "revival", "baroque", "rococo",
    "renaissance", "gothic", "romanesque", "neoclassical", "neoclassicism", "impressionism",
    "reign", "era", "phase", "art nouveau", "medieval", "group", "groups", "type", "workshop",
    "tribe", "kingdom of", "islamic", "christian", "buddhist", "hindu",
}

TITLE_STOP = {
    "the", "a", "an", "of", "and", "in", "on", "at", "with", "from", "to", "for", "by", "as",
    "portrait", "view", "views", "study", "studies", "head", "young", "old", "woman", "women",
    "man", "men", "lady", "girl", "girls", "boy", "boys", "still", "life", "landscape", "figure",
    "figures", "two", "three", "four", "five", "six", "seven", "seated", "standing",
    "self-portrait", "self", "st", "st.", "madame", "mrs", "mr", "mme", "mademoiselle",
    "monsieur", "le", "la", "les", "der", "die", "das", "el", "il", "lo", "los", "las", "de",
    "du", "des", "van", "von", "series", "from", "also", "known", "under", "near", "after",
    "part", "plate", "page", "leaf", "folio", "album", "book", "volume", "no", "number",
    "set", "pair", "one", "his", "her", "their", "its", "our", "my", "with", "without",
    "is", "are", "was", "this", "that", "these", "who", "what", "when", "where", "how", "why",
    "great", "little", "small", "large", "big", "first", "second", "third", "last", "new",
    "dance", "music", "evening", "morning", "night", "day", "spring", "summer", "autumn",
    "winter", "sunset", "sunrise", "flowers", "flower", "garden", "house", "street", "river",
    "sea", "boats", "boat", "bridge", "church", "interior", "harbor", "harbour", "mountain",
    "mountains", "road", "trees", "tree", "field", "fields", "water", "lilies", "bather",
    "bathers", "nude", "reclining", "sleeping", "dead", "christ", "virgin", "child", "saint",
    "holy", "family", "scene", "scenes", "battle", "death", "birth", "story", "allegory",
    "triumph", "adoration", "temptation", "vase", "bowl", "jar", "plate", "dish", "cup",
    "statue", "statuette", "relief", "fragment", "panel", "cover", "box", "case", "chair",
    "table", "cabinet", "armor", "helmet", "sword", "shield", "robe", "carpet", "rug",
    "folding", "screen", "hanging", "scroll", "handscroll", "pair", "untitled", "composition",
    "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x",
}

PLACE_DESC = re.compile(
    r"\b(city|town|village|hamlet|capital|commune|municipality|country|sovereign state|"
    r"region|province|prefecture|county|island|islands|archipelago|mountain|volcano|river|lake|"
    r"peninsula|valley|desert|archaeological site|ancient city|settlement|kingdom|empire|"
    r"district|borough|neighbou?rhood|port|cathedral|abbey|monastery|palace|castle|"
    r"harbou?r|forest|canal|temple|shrine|basilica|oblast|canton|governorate|emirate|"
    r"sultanate|caliphate|state of|state in|federal state|dynasty)\b", re.I)
PERSON_DESC = re.compile(
    r"(\(\s*(c\.\s*)?\d{1,4}\s*(BC|BCE)?\s*[–-]|\bborn\b|\b(painter|artist|sculptor|printmaker|"
    r"photographer|engraver|architect|king|queen|pharaoh|emperor|empress|prince|princess|duke|"
    r"duchess|count|countess|marquis|marquise|poet|writer|novelist|playwright|author|actress|"
    r"actor|politician|statesman|general|admiral|philosopher|composer|musician|singer|dancer|"
    r"merchant|banker|nobleman|noblewoman|aristocrat|socialite|scholar|scientist|physician|"
    r"explorer|courtesan|geisha|samurai|shogun|daimyo|monk|priest|pope|bishop|cardinal|caliph|"
    r"sultan|shah|khan|ruler|regent|consort|deity|goddess|god|hero|heroine|warrior|official|"
    r"vizier|nomarch|steward|scribe|high priest|chieftain|chief|courtier|mythological)\b)", re.I)
NONPLACE_DESC = re.compile(
    r"\b(family name|given name|surname|disambiguation|album|film|song|band|novel|journal|"
    r"magazine|ship|genus|species|asteroid|crater|software|video game|television|episode|"
    r"football|club|company|brand|newspaper|record label|painting by|artwork|wikimedia)\b", re.I)


def norm(s: str) -> str:
    return unicodedata.normalize("NFC", s or "").strip()


def fold(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    return "".join(c for c in s if not unicodedata.combining(c)).casefold()


def strip_paren(s: str) -> str:
    return re.sub(r"\s*\([^)]*\)", "", s or "").strip()


def clean_place(s: str) -> list[str]:
    """Messy Met place string → ordered candidate names."""
    s = norm(s)
    if not s:
        return []
    s = re.sub(r"\(\?\)|\?", "", s)
    out: list[str] = []
    paren = re.findall(r"\(([^)]*)\)", s)
    base = strip_paren(s)
    for part in re.split(r"\s+or\s+|\s+and\s+|/|;", base):
        part = part.strip(" ,.")
        low = part.lower()
        for q in G.QUALIFIERS:
            if low.startswith(q + " "):
                part = part[len(q) + 1:].strip()
                low = part.lower()
        if part:
            out.append(part)
    for p in paren:
        p = re.sub(r"^(formerly|ancient region of|present-day|modern|probably)\s+", "", p.strip(), flags=re.I)
        if p and not re.search(r"\d", p):
            out.append(p)
    return out


def word_in(term: str, text: str) -> bool:
    t = fold(term)
    if not t:
        return False
    return re.search(r"(?<![\w])" + re.escape(t) + r"(?![\w])", fold(text)) is not None


# ───────────────────────────── place resolution ─────────────────────────────

class Places:
    def __init__(self, wd: WD) -> None:
        self.wd = wd
        self._country: dict[str, dict | None] = {}
        self._modern: dict[str, dict | None] = {}

    @staticmethod
    def area(ent: dict) -> float | None:
        for s in WD.stmts(ent, "P2046"):
            v = s.get("v")
            if isinstance(v, dict) and "amount" in v:
                try:
                    a = abs(float(v["amount"]))
                except ValueError:
                    return None
                unit = v.get("unit", "")
                if unit.endswith("Q25343"):
                    a /= 1e6
                elif unit.endswith("Q35852"):
                    a /= 100
                elif unit.endswith("Q232291"):  # square mile
                    a *= 2.59
                return a
        return None

    @classmethod
    def kind(cls, ent: dict) -> str:
        p31 = set(WD.ids(ent, "P31"))
        area = cls.area(ent)
        if p31 & COUNTRY_CLASSES:
            return "region" if (area or 0) >= 2_500_000 else "country"
        if p31 & SETTLEMENT_CLASSES:
            return "city"
        if area is not None:
            if area >= 300_000:
                return "region"
            if area >= 8_000:
                return "country"
            return "city"
        if p31 & REGION_CLASSES:
            return "region"
        return "city"

    def precision(self, ent: dict) -> str:
        k = self.kind(ent)
        return {"country": "country", "city": "city", "region": "region"}[k]

    @staticmethod
    def short(name: str | None) -> str:
        if not name:
            return ""
        return SHORT_COUNTRY.get(name, name)

    async def coord_of(self, ent: dict | None, depth: int = 0) -> tuple[float, float] | None:
        if not ent:
            return None
        c = WD.coord(ent)
        if c and depth == 0 and set(WD.ids(ent, "P31")) & COUNTRY_CLASSES and (self.area(ent) or 0) >= 2_500_000:
            for q in WD.ids(ent, "P36")[:1]:
                cap = WD.coord(await self.wd.get(q))
                if cap:
                    return cap
        if c or depth > 3:
            return c
        for pid in ("P1366", "P17", "P131", "P30"):
            for q in WD.ids(ent, pid)[:1]:
                c = await self.coord_of(await self.wd.get(q), depth + 1)
                if c:
                    return c
        return None

    async def modern_country(self, ent: dict | None, depth: int = 0) -> dict | None:
        """The present-day country an entity belongs to (follows P17 / replaced-by / P131)."""
        if not ent:
            return None
        if ent["id"] in self._modern:
            return self._modern[ent["id"]]
        p31 = set(WD.ids(ent, "P31"))
        res = None
        if p31 & {"Q6256", "Q3624078", "Q1763527"} and not ent["claims"].get("P576"):
            res = ent
        elif depth < 5:
            for pid in ("P17", "P36", "P131", "P1366"):
                for q in WD.ids(ent, pid)[:3]:
                    if q == ent["id"]:
                        continue
                    res = await self.modern_country(await self.wd.get(q), depth + 1)
                    if res:
                        break
                if res:
                    break
            if res is None and p31 & COUNTRY_CLASSES:
                res = ent
        self._modern[ent["id"]] = res
        return res

    async def country(self, name: str) -> dict | None:
        """Country / country-like entity by (short) name."""
        key = fold(name)
        if key in self._country:
            return self._country[key]
        res = None
        hits = await self.wd.search(name)
        ents = await self.wd.many([h["id"] for h in hits])
        for strict in (True, False):
            for h in hits:
                e = ents.get(h["id"])
                if not e or not WD.coord(e):
                    continue
                labels = [fold(e.get("label") or "")] + [fold(a) for a in e.get("aliases", [])]
                if key not in labels and fold(h.get("label", "")) != key:
                    continue
                if strict and self.kind(e) not in ("country", "region"):
                    continue
                res = e
                break
            if res:
                break
        self._country[key] = res
        return res

    async def find_in(self, text: str, anchor: dict | None, maxkm: float = 900, city: bool = False) -> dict | None:
        if city:
            e = await self._find_in(text, anchor, maxkm, only_city=True)
            if e:
                return e
        return await self._find_in(text, anchor, maxkm)

    async def _find_in(self, text: str, anchor: dict | None, maxkm: float = 900, only_city: bool = False) -> dict | None:
        """Resolve a sub-place name, preferring hits inside `anchor` (a country entity)."""
        text = text.strip()
        if len(text) < 2:
            return None
        hits = await self.wd.search(text)
        hits = [h for h in hits if not NONPLACE_DESC.search(h.get("description", "") or "")]
        if not hits:
            return None
        ents = await self.wd.many([h["id"] for h in hits])
        acoord = WD.coord(anchor) if anchor else None
        cands = [(h, ents.get(h["id"])) for h in hits]
        cands = [(h, e) for h, e in cands if e and WD.coord(e)]
        if only_city:
            cands = [(h, e) for h, e in cands if self.kind(e) == "city"]
        key = fold(text.split(",")[0].strip())

        def label_ok(h, e) -> bool:
            labs = [fold(e.get("label") or ""), fold(h.get("label", ""))] + [fold(a) for a in e.get("aliases", [])]
            return any(l == key or l.startswith(key + ",") or l.startswith(key + " (") or key in l.split(", ") for l in labs) or key in (fold(h.get("match", {}).get("text", "")),)

        if anchor:
            for h, e in cands:
                if anchor["id"] in WD.ids(e, "P17") or e["id"] == anchor["id"]:
                    if label_ok(h, e):
                        return e
            if acoord:
                for h, e in cands:
                    if label_ok(h, e) and haversine(acoord, WD.coord(e)) <= maxkm:
                        return e
            return None
        for h, e in cands:
            if label_ok(h, e):
                return e
        return None


def demonym_country(word: str) -> str | None:
    w = fold(word).strip()
    for _ in range(2):
        if w in G.DEMONYM_TO_COUNTRY:
            return G.DEMONYM_TO_COUNTRY[w]
        w2 = re.sub(r"^(north|south|east|west|northwest|northeast|southwest|southeast|northern|southern|"
                    r"eastern|western|central|upper|lower|probably|possibly|old|new)[\s-]+", "", w)
        if w2 == w:
            break
        w = w2
    return None


def period_prefix(period: str) -> str | None:
    p = strip_paren(period)
    if not p or "," in p or len(p.split()) > 3 or re.search(r"\d", p):
        return None
    if fold(p) in GENERIC_WORDS:
        return None
    p = re.sub(r"\s+(period|dynasty)$", lambda m: "-" + m.group(1).lower(), p, flags=re.I)
    return p


def maker_workplace(maker_ent: dict, yb, ye) -> str | None:
    locs = [s for s in WD.stmts(maker_ent, "P937") if isinstance(s.get("v"), str)]
    timed = []
    for s in locs:
        q = s.get("q") or {}
        st, en = q.get("P580"), q.get("P582")
        sy = st.get("time") if isinstance(st, dict) else None
        ey = en.get("time") if isinstance(en, dict) else None
        if not (sy or ey):
            continue
        try:
            s0 = int(sy[:5]) if sy else -10**6
            e0 = int(ey[:5]) if ey else 10**6
        except ValueError:
            continue
        if yb is not None and ye is not None and s0 <= ye and e0 >= yb:
            timed.append(s["v"])
    if len(set(timed)) == 1:
        return timed[0]
    if len(locs) == 1:
        return locs[0]["v"]
    return None


async def resolve_place(raw: dict, P: Places, wd: WD, maker_ent: dict | None, obj_ent: dict | None) -> dict | None:
    """→ {label, lat, lon, precision, country (modern entity), extra_ents[], how} or None."""
    h = raw["hints"]
    extra: list[dict] = []

    async def finish(ent: dict, precision: str, label: str, how: str, country_ent: dict | None = None):
        c = await P.coord_of(ent)
        if not c:
            return None
        mc = country_ent or await P.modern_country(ent)
        if ent and ent not in extra:
            extra.append(ent)
        return {"label": label, "lat": c[0], "lon": c[1], "precision": precision,
                "country": mc, "extra": extra, "how": how}

    def cname(ent: dict | None) -> str:
        return P.short(ent.get("label")) if ent else ""

    def cprec(ent: dict) -> str:
        return "region" if P.kind(ent) == "region" else "country"

    async def via_workplace(country_ent: dict | None, how: str):
        """Maker's unambiguous work location, if it lies in the given country."""
        if not maker_ent:
            return None
        q = maker_workplace(maker_ent, raw.get("yearBegin"), raw.get("yearEnd"))
        if not q:
            return None
        e = await wd.get(q)
        if not e or not e.get("label") or not WD.coord(e):
            return None
        mc = await P.modern_country(e)
        if country_ent is not None:
            cm = await P.modern_country(country_ent) or country_ent
            if not mc or mc["id"] != cm["id"]:
                return None
        prec = P.precision(e)
        if prec == "region":
            prec = "country"
        lab = e["label"]
        cn = cname(mc)
        label = f"{lab}, {cn}" if cn and fold(cn) != fold(lab) and prec == "city" else (lab if prec == "city" else (cn or lab))
        return await finish(e, prec, label, how, mc)

    # ── anchor country from explicit country / culture / nationality ──
    anchor = None
    anchor_name = None
    for cand0 in clean_place(h.get("country", "")):
        for cand in [cand0] + [x.strip() for x in cand0.split(",") if x.strip()]:
            anchor = await P.country(cand)
            if anchor:
                anchor_name = cand
                break
        if anchor:
            break
    culture_parts = [p.strip() for p in re.split(r",", strip_paren(raw.get("culture", ""))) if p.strip()]
    culture_paren = re.findall(r"\(([^)]*)\)", raw.get("culture", "") or "")
    culture_anchor = None
    for cp in culture_parts[:1]:
        for c2 in clean_place(cp):
            nm = demonym_country(c2) or c2
            culture_anchor = await P.country(nm)
            if culture_anchor:
                break
    nat_anchor = None
    nat = clean_place(h.get("nationality", ""))
    if nat:
        nm = demonym_country(nat[0].split(",")[0]) or nat[0]
        nat_anchor = await P.country(nm)

    # ── 1. city ──
    for city in clean_place(h.get("city", "")):
        city = city.split(":")[0].strip()
        a = anchor or culture_anchor or nat_anchor
        e = None
        if a and h.get("state"):
            e = await P.find_in(f"{city}, {h['state']}", a, 5000, city=True)
        if a and not e:
            for st in [h.get("state") or "", h.get("subregion") or "", h.get("region") or ""]:
                for stc in clean_place(st)[:1]:
                    ste = await P.find_in(stc, a, 5000)
                    if ste and ste["id"] != a["id"]:
                        e = await P.find_in(city, ste, 600, city=True)
                if e:
                    break
        if not e:
            e = await P.find_in(city, a, 1200, city=True) if a else await P.find_in(city, None, city=True)
        if e:
            mc = await P.modern_country(e) or a
            lab = e.get("label") or city
            cn = cname(mc)
            label = f"{lab}, {cn}" if cn and fold(cn) != fold(lab) else lab
            r = await finish(e, "city", label, "city", mc)
            if r:
                return r

    # ── 1b. AIC place_of_origin text ──
    pt = h.get("placeText")
    if pt:
        a = None
        for q in h.get("originQids", []) + h.get("anchorQids", []):
            a = await P.modern_country(await wd.get(q))
            if a:
                break
        ce = await P.country(pt)
        if ce and set(WD.ids(ce, "P31")) & COUNTRY_CLASSES:
            r = await via_workplace(ce, "aic-country→workplace")
            if r:
                return r
            r = await finish(ce, cprec(ce), cname(ce) or pt, "aic-country", await P.modern_country(ce) or ce)
            if r:
                return r
        e = await P.find_in(pt, a, 1500, city=True) if a else await P.find_in(pt, None, city=True)
        if e and e.get("label"):
            mc = await P.modern_country(e) or a
            prec = P.precision(e)
            lab = e.get("label") or pt
            cn = cname(mc)
            label = f"{lab}, {cn}" if cn and fold(cn) != fold(lab) and prec != "country" else lab
            r = await finish(e, prec, label, "aic-place", mc)
            if r:
                return r

    # ── 2. Wikidata location of creation (P1071) ──
    for q in h.get("locQids", []):
        e = await wd.get(q)
        if not e or not e.get("label"):
            continue
        mc = await P.modern_country(e)
        prec = P.precision(e)
        lab = e.get("label") or ""
        cn = cname(mc)
        label = f"{lab}, {cn}" if cn and fold(cn) != fold(lab) and prec != "country" else (cn if prec == "country" and cn else lab)
        r = await finish(e, prec, label, "P1071", mc)
        if r:
            return r

    # ── 2b. in-situ works (frescoes, mosaics, monuments with their own coordinates) ──
    if h.get("insitu") and obj_ent and WD.coord(obj_ent):
        admin = None
        for q in WD.ids(obj_ent, "P131")[:1]:
            admin = await wd.get(q)
        for _ in range(3):
            if not admin or (set(WD.ids(admin, "P31")) & SETTLEMENT_CLASSES and not re.search(
                    r"(?i)municipality|bezirk|district|borough|arrondissement|municipio|neighbo|ward|quarter|parish", admin.get("label") or "")):
                break
            up = WD.ids(admin, "P131")[:1]
            nxt = await wd.get(up[0]) if up else None
            if not nxt or not set(WD.ids(nxt, "P31")) & SETTLEMENT_CLASSES:
                break
            admin = nxt
        mc = await P.modern_country(obj_ent)
        lab = (admin or {}).get("label") or ""
        cn = cname(mc)
        if lab:
            label = f"{lab}, {cn}" if cn and fold(cn) != fold(lab) else lab
            c = WD.coord(obj_ent)
            extra.append(admin)
            return {"label": label, "lat": c[0], "lon": c[1], "precision": "city",
                    "country": mc, "extra": extra, "how": "in-situ"}

    # ── 3. country (+ region/subregion inside it) ──
    pp = period_prefix(raw.get("period", ""))
    if anchor:
        subs = []
        for fld in ("subregion", "region"):
            for c in clean_place(h.get(fld, "")):
                parts = [x.strip() for x in c.split(",") if x.strip()]
                subs += list(reversed(parts))
        for c in culture_parts[1:] + culture_paren:
            subs += clean_place(c)
        for sub in subs:
            if fold(sub) == fold(anchor_name or "") or fold(sub) == fold(anchor.get("label") or ""):
                continue
            e = await P.find_in(sub, anchor)
            if e and e["id"] != anchor["id"]:
                prec = P.precision(e)
                if prec == "region":
                    prec = "country"  # a region inside a country: country-sized tolerance
                cn = cname(anchor)
                r = await finish(e, prec, f"{e.get('label') or sub}, {cn}", "country+sub", await P.modern_country(anchor) or anchor)
                if r:
                    return r
        r = await via_workplace(anchor, "country→workplace")
        if r:
            return r
        cn = cname(anchor)
        label = f"{pp} {cn}" if pp else cn
        r = await finish(anchor, cprec(anchor), label, "country", await P.modern_country(anchor) or anchor)
        if r:
            return r

    # ── 4. culture ──
    cult = raw.get("culture", "") or ""
    keys = [fold(strip_paren(cult))] + [fold(x) for x in culture_parts] + [fold(x) for x in culture_paren]
    # Specific sub-culture first ("Greek, Attic" → Attic), then the main one.
    ordered = keys[:1] + list(reversed(keys[1:]))
    for k in ordered:
        if k in G.CULTURE_PLACES:
            search, label, prec, modern = G.CULTURE_PLACES[k]
            mc = await P.country(modern)
            e = await P.find_in(search.split(",")[0], mc, 2500) or await P.find_in(search, None)
            if e:
                r = await finish(e, prec, label, "culture-table", await P.modern_country(mc) if mc else None)
                if r:
                    if mc:
                        extra.append(mc)
                    return r
    if culture_anchor:
        subs = []
        for c in culture_parts[1:] + culture_paren:
            subs += clean_place(c)
        for sub in subs:
            e = await P.find_in(sub, culture_anchor)
            if e and e["id"] != culture_anchor["id"]:
                prec = P.precision(e)
                if prec == "region":
                    prec = "country"
                cn = cname(culture_anchor)
                r = await finish(e, prec, f"{e.get('label') or sub}, {cn}", "culture+sub", await P.modern_country(culture_anchor) or culture_anchor)
                if r:
                    return r
        r = await via_workplace(culture_anchor, "culture→workplace")
        if r:
            return r
        cn = cname(culture_anchor)
        label = f"{pp} {cn}" if pp else cn
        r = await finish(culture_anchor, cprec(culture_anchor), label, "culture", await P.modern_country(culture_anchor) or culture_anchor)
        if r:
            return r
    elif cult:
        # Free-text culture: Wikidata search, prefer country/region entities with coords.
        for c in clean_place(culture_parts[0] if culture_parts else cult):
            ce = await P.country(c)
            if ce:
                prec = "region" if P.kind(ce) == "region" else "country"
                r = await finish(ce, prec, cname(ce), "culture-search", await P.modern_country(ce) or ce)
                if r:
                    return r

    # ── 5. creator's work location (Wikidata P937), when unambiguous for the date ──
    r = await via_workplace(None, "P937")
    if r:
        return r

    # ── 6. country of origin (P495) ──
    for q in h.get("originQids", []):
        e = await wd.get(q)
        if e:
            mc = await P.modern_country(e) or e
            cn = cname(mc) or e.get("label")
            label = f"{pp} {cn}" if pp else cn
            target = mc if mc and P.kind(e) != "region" else (e if WD.coord(e) else mc)
            r = await finish(target, cprec(target), label, "P495", mc)
            if r:
                return r

    # ── 7. nationality (Met text) → citizenship (P27) → birthplace (P19) ──
    if nat_anchor:
        r = await via_workplace(nat_anchor, "nationality→workplace")
        if r:
            return r
        cn = cname(nat_anchor)
        r = await finish(nat_anchor, cprec(nat_anchor), cn, "nationality", await P.modern_country(nat_anchor) or nat_anchor)
        if r:
            return r
    if maker_ent:
        for q in WD.ids(maker_ent, "P27"):
            e = await wd.get(q)
            mc = await P.modern_country(e)
            if not e:
                continue
            target = e if WD.coord(e) and e.get("label") else (mc or e)
            cn = cname(target)
            r = await finish(target, cprec(target), cn, "P27", mc)
            if r:
                if mc is not e and e not in extra:
                    extra.append(e)
                return r
        for q in WD.ids(maker_ent, "P19"):
            e = await wd.get(q)
            if e and WD.coord(e):
                mc = await P.modern_country(e)
                lab = e.get("label") or ""
                cn = cname(mc)
                r = await finish(e, "city", f"{lab}, {cn}" if cn and fold(cn) != fold(lab) else lab, "P19", mc)
                if r:
                    return r
    return None


# ───────────────────────────── redactions ─────────────────────────────

def name_parts(name: str) -> list[str]:
    out = []
    for tok in re.split(r"[\s,()\[\]\"“”]+", name):
        tok = tok.strip(".'’-")
        if len(tok) >= 3 and fold(tok) not in G.NAME_PARTICLES and not re.search(r"\d", tok):
            out.append(tok)
        # hyphenated names: "Toulouse-Lautrec" → also "Toulouse", "Lautrec"
        if "-" in tok:
            for sub in tok.split("-"):
                if len(sub) >= 3 and fold(sub) not in G.NAME_PARTICLES:
                    out.append(sub)
    return out


def country_forms(ent: dict | None) -> list[str]:
    if not ent:
        return []
    out = []
    lab = ent.get("label") or ""
    out += [lab, Places.short(lab)]
    out += [a for a in ent.get("aliases", []) if len(a) >= 3 and not re.search(r"\d", a)]
    out += WD.strings(ent, "P1549")  # demonyms (en)
    short = Places.short(lab)
    out += G.COUNTRY_EXTRA_NAMES.get(short, [])
    for dem, cn in G.DEMONYM_TO_COUNTRY.items():
        if cn == short and len(dem) >= 3:
            out.append(dem.title() if "-" not in dem else "-".join(p.capitalize() for p in dem.split("-")))
    return out


async def proper_noun_terms(text: str, wd: WD, ctx: list[str], cache: dict,
                            places_only: bool = False, skip: set | None = None) -> list[str]:
    """Title/movement words that name a place, or a specific person/deity tied to the answer.

    A word counts only if Wikidata knows it chiefly as a proper noun: when a lowercase
    (common-noun) item with the same label shows up in the hits, the word is ordinary English.
    """
    out = []
    toks = re.findall(r"[A-ZÀ-ÖØ-Þ][\w’'\-]+", text)
    seen = set(skip or ())
    for raw_tok in toks:
        tok = re.sub(r"[’']s$", "", raw_tok).strip("-’'")
        ft = fold(tok)
        if len(tok) < 3 or ft in seen or ft in TITLE_STOP or ft in G.UNIVERSAL_FIGURES or ft in GENERIC_WORDS:
            continue
        seen.add(ft)
        if ft in cache:
            verdict = cache[ft]
        else:
            verdict = None
            hits = await wd.search(tok, limit=7)
            singulars = {ft, ft[:-1] if ft.endswith("s") else ft, ft[:-2] if ft.endswith("es") else ft}
            common = any((h.get("label") or "")[:1].islower() and fold(h.get("label") or "") in singulars for h in hits)
            if not common:
                for h in hits[:4]:
                    lab = h.get("label", "") or ""
                    desc = h.get("description", "") or ""
                    if not lab or not lab[0].isupper():
                        continue
                    if not re.search(r"(?<!\w)" + re.escape(ft) + r"(?!\w)", fold(lab)):
                        continue
                    if re.search(r"\b(family name|given name|surname|disambiguation|wikimedia|painting by|artwork by|sculpture by|work by|print by|film|album|song|novel)\b", desc, re.I):
                        continue
                    if PLACE_DESC.search(desc):
                        verdict = "place:" + desc
                        break
                    if PERSON_DESC.search(desc):
                        verdict = "person:" + desc
                        break
                    verdict = "other:" + desc
                    break
            cache[ft] = verdict
        if not verdict:
            continue
        kind, _, desc = verdict.partition(":")
        if places_only:
            if kind == "place":
                out.append(tok)
            continue
        # a place, person, deity… counts only when Wikidata ties it to the answer's place
        if any(word_in(c, desc) for c in ctx if len(c) >= 4):
            out.append(tok)
    return out


def finalize_redactions(terms: list[str], keep: set | None = None) -> list[str]:
    seen: dict[str, str] = {}
    for t in terms:
        if not t:
            continue
        t = norm(re.sub(r"\s+", " ", str(t)))
        if t.count("(") != t.count(")"):
            t = t.replace("(", " ").replace(")", " ")
            t = re.sub(r"\s+", " ", t)
        t = t.strip(" ,.;:[]\"'")
        if len(t) < 3 or re.fullmatch(r"[\d\W]+", t):
            continue
        # 3-letter terms: keep proper words (Edo, Ife, Nok) and USA; drop codes / lowercase noise
        if len(t) == 3 and not (re.fullmatch(r"[A-Z][a-zà-ÿ]{2}", t) or t == "USA"):
            continue
        if fold(t) not in (keep or ()) and (
                fold(t) in GENERIC_WORDS or fold(t) in G.NAME_PARTICLES or fold(t) in TITLE_STOP and " " not in t):
            continue
        k = fold(t)
        if k not in seen:
            seen[k] = t
    return sorted(seen.values(), key=lambda s: (-len(s), s))


def leaks(text: str, redactions: list[str]) -> bool:
    return any(word_in(r, text) for r in redactions)


# ───────────────────────────── leads ─────────────────────────────

WITNESS_PROPS = [("P180", "Depicts"), ("P136", "Genre"), ("P135", "Movement"), ("P186", "Material"),
                 ("P2079", "Technique"), ("P31", "Kind")]


def generic_class(*texts: str) -> str:
    blob = " ".join(t.lower() for t in texts if t)
    for kws, name in G.GENERIC_CLASSES:
        if any(k in blob for k in kws):
            return name
    return "Object"


async def medium_wiki(medium: str, wd: WD, redactions: list[str]) -> str | None:
    low = fold(medium)
    if not low:
        return None
    best = None
    for kw, art in G.MEDIUM_ARTICLES:
        m = re.search(r"(?<![a-z])" + re.escape(fold(kw)), low)
        if m:
            key = (m.start(), -len(kw))
            if best is None or key < best[0]:
                best = (key, art)
    if best:
        return best[1]
    first = re.split(r"[;,]", medium)[0]
    for r in redactions:
        first = re.sub(r"(?i)\b" + re.escape(r) + r"\b", " ", first)
    first = re.sub(r"\s+", " ", first).strip()
    if len(first) < 3:
        return None
    hits = await wd.wp_search(first, 3)
    for h in hits:
        t = h.get("title", "")
        if t and not leaks(t, redactions):
            return t.replace(" ", "_")
    return None


# ───────────────────────────── case assembly ─────────────────────────────

GENRE_SINGULAR = {
    "Paintings": "Painting", "Drawings": "Drawing", "Prints": "Print", "Photographs": "Photograph",
    "Posters": "Poster", "Vessels": "Vessel", "Textiles": "Textile", "Musical Instruments": "Musical instrument",
    "Books and Manuscripts": "Book or manuscript", "Ceramics": "Ceramic", "Clocks": "Clock",
    "Funerary Objects": "Funerary object", "Object": "Decorative object", "Artwork": "Decorative object",
    "Relief sculpture": "Sculpture", "Fresco": "Painting", "Mosaic": "Mosaic", "Tapestry": "Textile",
    "Woodwork": "Woodwork", "Jewelry": "Jewelry", "Glass": "Glass", "Metalwork": "Metalwork",
    "Furniture": "Furniture", "Arms and Armor": "Arms and armor",
}

CLASS_OF_GENRE = {
    "Painting": "Paintings", "Sculpture": "Sculpture", "Relief sculpture": "Sculpture",
    "Print": "Prints", "Poster": "Posters", "Photograph": "Photographs", "Drawing": "Drawings",
    "Fresco": "Paintings", "Tapestry": "Textiles", "Mosaic": "Mosaics",
}


def genre_hint_monument(ent: dict, typ: str, sl: int) -> bool:
    if S.WD_TYPE_GENRE.get(typ) not in ("Sculpture", "Relief sculpture"):
        return False
    lab = ent.get("enwiki") or ent.get("label") or ""
    dull = re.search(r"(?i)\b(monument|memorial|statue of|equestrian|bust of|statue|cenotaph|obelisk|column)\b", lab)
    return bool(dull) and sl < 25


def clean_movement(m: str | None) -> str | None:
    if not m:
        return None
    m = m.strip()
    if re.search(r"(?i)\b(century|\d{2,4}s?)\b", m) or re.fullmatch(r"Q\d+", m):
        return None
    return m[0].upper() + m[1:]


def is_real_maker(name: str) -> bool:
    n = fold(name).strip()
    if not n or len(n) < 3:
        return False
    if any(n.startswith(x) for x in G.NON_MAKERS):
        return False
    if n[0].islower() and not re.match(r"^(van|de|di|da|del|von|le|la)\b", n):
        return False
    return True


async def build_case(raw: dict, wd: WD, P: Places, tcache: dict) -> tuple[dict | None, str | None]:
    # years
    yb, ye = raw.get("yearBegin"), raw.get("yearEnd")
    if yb is None or ye is None or (yb == 0 and ye == 0 and not re.search(r"\d", raw.get("dateText") or "")):
        return None, "no usable date"
    yb, ye = int(yb), int(ye)
    if yb > ye:
        yb, ye = ye, yb
    raw["yearBegin"], raw["yearEnd"] = yb, ye

    obj_ent = await wd.get(raw.get("objectQid"))
    if raw["source"] == "met" and obj_ent:
        # Wikidata's location of creation / country of origin for the Met object, as fallbacks
        raw["hints"].setdefault("locQids", WD.ids(obj_ent, "P1071")[:1])
        raw["hints"].setdefault("originQids", WD.ids(obj_ent, "P495")[:1])
    maker_ent = await wd.get(raw.get("makerQid")) if raw.get("makerQid") else None

    place = await resolve_place(raw, P, wd, maker_ent, obj_ent)
    if not place:
        return None, "place unresolved"
    lat, lon = place["lat"], place["lon"]
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (abs(lat) < 0.01 and abs(lon) < 0.01):
        return None, "bad coordinates"

    # maker
    maker = None
    mname = norm(raw.get("makerName") or "")
    if is_real_maker(mname) or (maker_ent and maker_ent.get("label")):
        if not is_real_maker(mname):
            mname = maker_ent.get("label")
        aliases = [mname]
        if maker_ent:
            aliases += [maker_ent.get("label") or ""] + maker_ent.get("aliases", [])
        for extra in raw.get("makerAliases", []):
            aliases.append(extra)
        aliases = list(dict.fromkeys(
            a for a in (norm(x) for x in aliases)
            if a and len(a) >= 4 and re.search(r"[A-Za-zÀ-ÿ]{3}", a)
            and not re.search(r"[^\x00-\u024f\u1e00-\u1eff\s.'’\-()&,]", a)))
        maker = {"name": mname, "aliases": [a for a in aliases if a != mname]}
        if maker_ent:
            maker["wikidata"] = maker_ent["id"]

    # redactions
    red: list[str] = []
    ctx: list[str] = []
    maker_red: list[str] = []
    if maker:
        red += [maker["name"]] + maker["aliases"]
        red += name_parts(maker["name"])
        if maker_ent and maker_ent.get("label"):
            red += name_parts(maker_ent["label"])
    maker_red = list(red)
    for fld in ("culture", "period", "dynasty"):
        v = raw.get(fld) or ""
        if v:
            red += [v, strip_paren(v)]
            for part in re.split(r"[,;()]|\s+or\s+", strip_paren(v)):
                part = part.strip()
                if part:
                    red.append(part)
                    words = part.split()
                    if len(words) > 1 and fld != "dynasty":
                        red += [w for w in words if fold(w) not in GENERIC_WORDS and len(w) >= 3 and not re.search(r"\d", w)]
    h = raw["hints"]
    for fld in ("country", "state", "region", "subregion", "city", "placeText"):
        v = h.get(fld) or ""
        if v:
            red.append(v)
            for c in clean_place(v):
                red.append(c)
                red += [x.strip() for x in c.split(",")]
    nat = h.get("nationality") or ""
    if nat:
        red += [x.strip() for x in re.split(r"[,()]", nat) if x.strip()]
        red += [w for w in re.findall(r"[A-Z][\w\-]+", nat)]
    # place label + entities
    lab = place["label"]
    red.append(lab)
    red += [x.strip() for x in re.split(r"[,()–]|\s+\(|-period|-dynasty", lab) if x.strip()]
    for pe in place["extra"]:
        if pe and P.kind(pe) != "region" or (pe and len((pe.get("label") or "")) > 3):
            red += [pe.get("label") or ""] + [a for a in pe.get("aliases", []) if len(a) >= 3]
            red += WD.strings(pe, "P1549")
    mc = place.get("country")
    red += country_forms(mc)
    # culture-derived demonyms ("Japanese" for culture "Japan")
    for w in re.findall(r"[A-Za-z][\w\-]+", raw.get("culture", "") or ""):
        cn = demonym_country(w)
        if cn:
            red.append(cn)
    maker_terms = {fold(x) for x in maker_red}
    ctx = [r for r in red if r and fold(r) not in maker_terms]
    # movement: redact only the place words inside it ("Hudson River school" → "Hudson River")
    mv = clean_movement(raw.get("movement")) or ""
    mv_terms = []
    if mv:
        for tok in re.findall(r"[A-Za-z][\w\-]+", mv):
            if demonym_country(tok) or tok.lower() in ("venetian", "florentine", "sienese", "flemish", "dutch"):
                mv_terms.append(tok)
        mv_terms += await proper_noun_terms(mv, wd, [], tcache, places_only=True)
        mv_terms = [t for t in mv_terms if fold(t) not in GENERIC_WORDS]
        red += mv_terms
    title_terms = await proper_noun_terms(raw.get("title") or "", wd, ctx, tcache, skip=maker_terms)
    red += title_terms

    # tags: a depicted place near the answer, or a person/deity tied to the answer country,
    # is a giveaway → drop the tag and redact its name everywhere else
    tags = []
    pre = finalize_redactions(red)
    ans_country = (place.get("country") or {}).get("id")
    for t in raw.get("tags", [])[:12]:
        rec = {"term": t["term"]}
        te = await wd.get(t.get("qid")) if t.get("qid") else None
        wiki = t.get("wiki") or (te.get("enwiki") if te else None)
        give = False
        if te:
            tc = WD.coord(te)
            if tc and haversine(tc, (lat, lon)) < 1500:
                give = True
            elif "Q5" in WD.ids(te, "P31") or re.search(r"\b(deity|goddess|god|pharaoh|king|queen|emperor)\b", te.get("desc") or "", re.I):
                if any(word_in(c, te.get("desc") or "") for c in ctx if len(c) >= 4):
                    give = True
                elif ans_country:
                    for q in WD.ids(te, "P27")[:2]:
                        mcq = await P.modern_country(await wd.get(q))
                        if mcq and mcq["id"] == ans_country:
                            give = True
        if give:
            red.append(t["term"])
            if te:
                red += [te.get("label") or ""] + [a for a in te.get("aliases", []) if len(a) >= 4][:5]
            continue
        if leaks(t["term"], pre):
            continue
        if wiki:
            rec["wiki"] = wiki.replace(" ", "_")
        tags.append(rec)
        if len(tags) >= 10:
            break
    keep = {fold(x) for x in maker_red if fold(x) not in G.NAME_PARTICLES and fold(x) not in ("painter", "master", "elder", "younger")}
    redactions = finalize_redactions(red, keep)

    # leads
    leads: dict = {}
    if tags:
        leads["tags"] = tags
    medium = norm(raw.get("medium") or "")
    if medium:
        mw = await medium_wiki(medium, wd, redactions)
        leads["medium"] = {"text": medium}
        if mw:
            leads["medium"]["wiki"] = mw
    if raw.get("department"):
        leads["department"] = raw["department"]
    if maker and maker_ent and maker_ent.get("enwiki"):
        ex = (await wd.extracts([maker_ent["enwiki"]])).get(maker_ent["enwiki"])
        mk = {"wiki": maker_ent["enwiki"].replace(" ", "_")}
        if ex:
            # keep the first paragraph or two (the intro can be long)
            paras = [p for p in ex.split("\n") if p.strip()]
            mk["extract"] = "\n".join(paras[:2])[:1500]
        leads["maker"] = mk
    witness = []
    if obj_ent:
        used = {fold(t["term"]) for t in tags}
        for pid, label in WITNESS_PROPS:
            for q in WD.ids(obj_ent, pid)[:3]:
                ve = await wd.get(q)
                val = ve.get("label") if ve else None
                if not val or re.fullmatch(r"Q\d+", val):
                    continue
                if leaks(val, redactions) or fold(val) in used:
                    continue
                if pid == "P31" and fold(val) in ("painting", "work of art", "artwork", "sculpture"):
                    continue
                used.add(fold(val))
                witness.append({"label": label, "value": val})
                if len(witness) >= 5:
                    break
            if len(witness) >= 5:
                break
    if witness:
        leads["witness"] = witness

    n_leads = sum(1 for k in ("tags", "medium", "department", "maker", "witness") if leads.get(k))
    if n_leads < 3:
        return None, "fewer than 3 leads"

    # classification
    cls = norm(raw.get("classification") or "")
    if re.match(r"(?i)(chordophone|aerophone|idiophone|membranophone|electrophone)", cls):
        cls = "Musical Instruments"
    if cls and leaks(cls, redactions):
        cls = ""
    if not cls:
        cls = generic_class(raw.get("objectName", ""), raw.get("genre") or "", medium, raw.get("department", ""))
        if leaks(cls, redactions):
            cls = "Object"
    genre = raw.get("genre") or generic_class(cls, raw.get("objectName", ""), medium)
    genre = GENRE_SINGULAR.get(genre, genre)

    pop = int(raw.get("popularity") or (obj_ent.get("sitelinks") if obj_ent else 0) or 0)
    movement = clean_movement(raw.get("movement"))
    if not movement and obj_ent:
        for q in WD.ids(obj_ent, "P135")[:1]:
            me = await wd.get(q)
            movement = clean_movement(me.get("label") if me else None)

    # difficulty
    d = 3.0
    if pop >= 60:
        d -= 2
    elif pop >= 25:
        d -= 1
    elif pop < 5:
        d += 0.5
    if maker and maker_ent and (maker_ent.get("sitelinks") or 0) >= 80:
        d -= 0.5
    if ye < 0:
        d += 1
    elif not maker and ye < 1500:
        d += 0.5
    if place["precision"] == "region":
        d += 0.25
    difficulty = max(1, min(5, round(d)))

    answer = {
        "title": norm(raw["title"]) or "Untitled",
        "dateText": norm(raw.get("dateText") or "") or (str(yb) if yb == ye else f"{yb}–{ye}"),
        "yearBegin": yb, "yearEnd": ye,
        "place": {"label": place["label"], "lat": lat, "lon": lon, "precision": place["precision"]},
    }
    if maker:
        answer["maker"] = maker
    for fld in ("culture", "period"):
        if raw.get(fld):
            answer[fld] = norm(raw[fld])
    if movement:
        answer["movement"] = movement
    if genre:
        answer["genre"] = genre
    answer["url"] = raw["url"]
    answer["credit"] = raw["credit"]

    case = {
        "id": raw["id"], "source": raw["source"], "objectId": raw["objectId"],
        "image": {"small": raw["imgSmall"], "full": raw["imgFull"], "focus": {"x": 0.5, "y": 0.5}},
        "classification": cls, "answer": answer, "leads": leads, "redactions": redactions,
        "difficulty": difficulty,
    }
    if pop:
        case["popularity"] = pop
    case["_meta"] = {"how": place["how"], "country": Places.short((mc or {}).get("label")) if mc else None,
                     "titleTerms": title_terms, "movementTerms": mv_terms}
    return case, None


# ───────────────────────────── Wikidata/AIC raws ─────────────────────────────

async def wd_raw(q: str, ent: dict, sl: int, typ: str, wd: WD, aic: dict | None) -> tuple[dict | None, str | None]:
    imgs = WD.strings(ent, "P18")
    if not imgs:
        return None, "wd: no image"
    yrs = S.wd_years(ent)
    if not yrs:
        return None, "wd: no inception"
    b, e, dtext = yrs
    if e > MAX_INCEPTION:
        return None, "wd: after 1930 (copyright)"
    if genre_hint_monument(ent, typ, sl):
        return None, "wd: civic monument / statue of a person (low popularity)"
    small, full = S.commons_urls(imgs[0])
    creators = [c for c in WD.ids(ent, "P170") if c not in S.ANONYMOUS_QIDS]
    maker_q = creators[0] if creators else None
    maker_ent = await wd.get(maker_q) if maker_q else None
    if maker_ent and maker_ent.get("label") and re.match(r"(?i)^(anonymous|unknown)", maker_ent["label"]):
        maker_q, maker_ent = None, None
    # depicts → tags
    tags = []
    for d in WD.ids(ent, "P180")[:8]:
        de = await wd.get(d)
        if de and de.get("label") and not re.fullmatch(r"Q\d+", de["label"]):
            tags.append({"term": de["label"], "wiki": de.get("enwiki"), "qid": d})
    mats = []
    for m in WD.ids(ent, "P186")[:4]:
        me = await wd.get(m)
        if me and me.get("label"):
            mats.append(me["label"])
    medium = ", ".join(mats)
    if len(mats) == 2 and "canvas" in fold(mats[1]) or len(mats) == 2 and fold(mats[1]) in ("panel", "wood", "paper", "oak", "poplar wood"):
        medium = f"{mats[0]} on {mats[1]}"
    coll = None
    for c in WD.ids(ent, "P195")[:3]:
        ce = await wd.get(c)
        if ce and ce.get("label") and not re.fullmatch(r"Q\d+", ce["label"]):
            coll = ce["label"]
            break
    movement = None
    for mq in WD.ids(ent, "P135")[:1]:
        me = await wd.get(mq)
        movement = clean_movement(me.get("label") if me else None)
    title = ent.get("label")
    if ent.get("enwiki"):
        title = re.sub(r"\s*\((painting|sculpture|statue|fresco|artwork|print|drawing|poster|photograph|\d{3,4}|[A-Z][^)]*)\)$", "", ent["enwiki"]).strip() or title
    if not title:
        return None, "wd: no English title"
    url = f"https://en.wikipedia.org/wiki/{ent['enwiki'].replace(' ', '_')}" if ent.get("enwiki") else f"https://www.wikidata.org/wiki/{q}"
    credit = "Wikimedia Commons" + (f"; {coll}" if coll else "")
    genre = S.WD_TYPE_GENRE.get(typ, "Artwork")
    raw = {
        "source": "wikidata", "objectId": q, "id": f"wd-{q}", "title": title, "dateText": dtext,
        "yearBegin": b, "yearEnd": e, "imgSmall": small, "imgFull": full,
        "classification": CLASS_OF_GENRE.get(genre, genre), "genre": genre,
        "objectName": genre, "medium": medium, "department": coll or "",
        "credit": credit, "url": url, "tags": tags,
        "makerName": maker_ent.get("label") if maker_ent else "", "makerQid": maker_q,
        "objectQid": q, "popularity": sl, "movement": movement,
        "culture": "", "period": "", "dynasty": "",
        "hints": {"locQids": WD.ids(ent, "P1071")[:1], "originQids": WD.ids(ent, "P495")[:1],
                  "insitu": bool(WD.coord(ent)) and (genre in ("Fresco", "Mosaic") or (
                      genre in ("Sculpture", "Relief sculpture") and not WD.ids(ent, "P195")))},
    }
    if aic and genre == "Artwork":
        genre = generic_class(aic.get("classification_title") or "", aic.get("medium_display") or "")
    if aic:
        raw.update({"genre": genre})
        raw.update({
            "source": "aic", "objectId": aic["id"], "id": f"aic-{aic['id']}",
            "title": aic.get("title") or title,
            "dateText": aic.get("date_display") or dtext,
            "yearBegin": min(b, aic["date_start"]) if aic.get("date_start") is not None else b,
            "yearEnd": max(e, aic["date_end"]) if aic.get("date_end") is not None else e,
            "classification": CLASS_OF_GENRE.get(genre) or generic_class(aic.get("classification_title") or "", aic.get("medium_display") or ""),
            "medium": aic.get("medium_display") or medium,
            "department": aic.get("department_title") or "Art Institute of Chicago",
            "credit": "Art Institute of Chicago, " + (aic.get("credit_line") or "").strip(),
            "url": f"https://www.artic.edu/artworks/{aic['id']}",
            "movement": movement or clean_movement(aic.get("style_title")),
        })
        if not tags:
            raw["tags"] = [{"term": t.capitalize()} for t in (aic.get("subject_titles") or [])[:8]]
        raw["hints"]["placeText"] = aic.get("place_of_origin") or ""
        if aic.get("artist_title"):
            raw["makerAliases"] = [aic["artist_title"]]
            if not raw["makerName"]:
                raw["makerName"] = aic["artist_title"]
        if raw["yearEnd"] > MAX_INCEPTION:
            return None, "aic: after 1930"
    if maker_ent:
        raw["hints"]["anchorQids"] = WD.ids(maker_ent, "P27")[:1]
    return raw, None


# ───────────────────────────── balancing ─────────────────────────────

def region_of(lat: float, lon: float) -> str:
    if (lon < -120 and lat < 25) or lon > 160 or (lat < -8 and lon > 112) or (lat < 0 and lon > 128):
        return "Oceania"
    if lon < -30:
        if lat >= 23:
            return "North America"
        if lat >= 7:
            return "Mesoamerica & Caribbean"
        return "South America"
    if lat >= 50 and lon <= 60:
        return "Europe"
    if lat >= 34.5 and -25 <= lon <= 40 and not (lon > 26 and lat < 42.5):
        return "Europe"
    if lat < 37.5 and -20 <= lon <= 52 and not (lon > 33 and lat > 12):
        return "North Africa" if lat > 15 else "Sub-Saharan Africa"
    if lon <= 60 or (lon <= 75 and lat >= 36.5):
        return "West & Central Asia"
    if lon <= 92 and lat < 29.5:
        return "South Asia"
    if lon > 92 and lat < 22:
        return "Southeast Asia"
    return "East Asia"


def era_of(yb: int, ye: int) -> str:
    m = (yb + ye) / 2
    if m < 0:
        return "BCE"
    if m < 1000:
        return "0–999"
    if m < 1500:
        return "1000–1499"
    if m < 1800:
        return "1500–1799"
    return "1800+"


def balance(cases: list[dict], dropped: Counter, target: int = 3000) -> list[dict]:
    # rank: famous first, Met highlights always in
    def score(c):
        return (c["popularity"] if "popularity" in c else 0) + (10 if c["_meta"].get("highlight") else 0)

    cases = sorted(cases, key=lambda c: (-score(c), c["id"]))
    per_maker: Counter = Counter()
    per_movement: Counter = Counter()
    per_region_era: Counter = Counter()
    per_cell_paint: Counter = Counter()
    MAX_MAKER, MAX_MOVEMENT = 4, 20
    CELL_CAP = {("Europe", "1800+"): 620, ("Europe", "1500–1799"): 400, ("Europe", "1000–1499"): 320}
    out = []
    for c in cases:
        a = c["answer"]
        mk = fold(a["maker"]["name"]) if a.get("maker") else None
        mv = fold(a.get("movement") or "")
        cell = (region_of(a["place"]["lat"], a["place"]["lon"]), era_of(a["yearBegin"], a["yearEnd"]))
        modern = a["yearBegin"] >= 1860 and a["yearEnd"] <= 1930
        if mk and per_maker[mk] >= (MAX_MAKER + 1 if modern else MAX_MAKER):
            dropped["balance: >4 works by maker"] += 1
            continue
        if mv and per_movement[mv] >= MAX_MOVEMENT:
            dropped["balance: movement cap"] += 1
            continue
        g = c["answer"].get("genre") or ""
        if g == "Painting" and per_cell_paint[cell] >= int(CELL_CAP.get(cell, 400) * 0.8):
            dropped["balance: painting share of region×era cap"] += 1
            continue
        if per_region_era[cell] >= CELL_CAP.get(cell, 400):
            dropped["balance: region×era cap"] += 1
            continue
        if len(out) >= target:
            dropped["balance: pool size cap"] += 1
            continue
        if mk:
            per_maker[mk] += 1
        if mv:
            per_movement[mv] += 1
        per_region_era[cell] += 1
        if g == "Painting":
            per_cell_paint[cell] += 1
        out.append(c)
    return out


# ───────────────────────────── report ─────────────────────────────

def write_report(path: Path, pool: dict, dropped: Counter, considered: Counter, sizes: dict) -> None:
    cases = pool["cases"]
    L = [f"# Rabbit Hole case pool — {pool['version']}", "", f"Built {pool['built']}", ""]
    L += ["## Counts", "", f"- cases written: **{len(cases)}**"]
    for k, v in considered.most_common():
        L.append(f"- candidates from {k}: {v}")
    for k, v in sizes.items():
        L.append(f"- {k}: {v}")
    L += ["", "## Dropped", "", "| reason | n |", "|---|---|"]
    for k, v in dropped.most_common():
        L.append(f"| {k} | {v} |")

    def table(title, counter):
        L.extend(["", f"## By {title}", "", f"| {title} | n | % |", "|---|---|---|"])
        n = max(1, sum(counter.values()))
        for k, v in counter.most_common():
            L.append(f"| {k} | {v} | {100 * v / n:.1f} |")

    table("source", Counter(c["source"] for c in cases))
    table("region", Counter(region_of(c["answer"]["place"]["lat"], c["answer"]["place"]["lon"]) for c in cases))
    eras = ["BCE", "0–999", "1000–1499", "1500–1799", "1800+"]
    ec = Counter(era_of(c["answer"]["yearBegin"], c["answer"]["yearEnd"]) for c in cases)
    L.extend(["", "## By era", "", "| era | n | % |", "|---|---|---|"])
    for e in eras:
        L.append(f"| {e} | {ec[e]} | {100 * ec[e] / max(1, len(cases)):.1f} |")
    table("genre", Counter(c["answer"].get("genre") or "?" for c in cases))
    mv = Counter(c["answer"].get("movement") or "(none)" for c in cases)
    L.extend(["", "## By movement (top 40)", "", "| movement | n |", "|---|---|"])
    for k, v in mv.most_common(40):
        L.append(f"| {k} | {v} |")
    table("place precision", Counter(c["answer"]["place"]["precision"] for c in cases))
    table("difficulty", Counter(str(c.get("difficulty")) for c in cases))
    table("place resolved via", Counter(c.get("_how", "?") for c in cases))
    lc = Counter()
    for c in cases:
        for k in ("tags", "medium", "department", "maker", "witness"):
            if c["leads"].get(k):
                lc[k] += 1
    table("lead availability", lc)
    L += ["", "## 10 random cases", ""]
    rng = random.Random(pool["version"])
    for c in rng.sample(cases, min(10, len(cases))):
        a = c["answer"]
        L += [f"### {c['id']} — {a['title'][:120]}", "",
              f"- {c['classification']} · {a.get('genre')} · {a['dateText']} ({a['yearBegin']}…{a['yearEnd']}) · difficulty {c.get('difficulty')} · popularity {c.get('popularity', 0)}",
              f"- place: {a['place']['label']} ({a['place']['lat']}, {a['place']['lon']}, {a['place']['precision']})",
              f"- maker: {a['maker']['name'] if a.get('maker') else '—'} · movement: {a.get('movement') or '—'}",
              f"- leads: tags={[t['term'] for t in c['leads'].get('tags', [])][:6]} medium={c['leads'].get('medium')} dept={c['leads'].get('department')} maker={(c['leads'].get('maker') or {}).get('wiki')} witness={c['leads'].get('witness')}",
              f"- redactions ({len(c['redactions'])}): {', '.join(c['redactions'][:40])}",
              f"- image: {c['image']['small']}", ""]
    path.write_text("\n".join(L) + "\n")


# ───────────────────────────── main ─────────────────────────────

async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0, help="sample run: N candidates per source")
    ap.add_argument("--out", type=Path, default=OUT_DEFAULT)
    ap.add_argument("--no-wikidata", action="store_true")
    ap.add_argument("--target", type=int, default=3000)
    args = ap.parse_args()

    f = Fetcher()
    wd = WD(f)
    P = Places(wd)
    dropped: Counter = Counter()
    considered: Counter = Counter()

    def log(*a):
        print(*a, file=sys.stderr, flush=True)

    # ── Met highlights ──
    met_ids = await S.met_highlight_ids(f)
    if args.limit:
        met_ids = met_ids[: args.limit]
    log(f"met highlights: {len(met_ids)}")
    met_objs = await asyncio.gather(*(f.json(S.MET_OBJECT.format(i)) for i in met_ids))
    raws: list[dict] = []
    met_seen: set[int] = set()
    for o in met_objs:
        considered["met highlights"] += 1
        why = S.met_ok(o)
        if why:
            dropped[why] += 1
            continue
        met_seen.add(o["objectID"])
        r = S.met_raw(o)
        raws.append(r)

    # ── Wikidata spine + AIC ──
    if not args.no_wikidata:
        cands = await S.wikidata_candidates(f)
        log(f"wikidata candidates: {len(cands)}")
        aic_list = await S.aic_boosted(f)
        log(f"aic boosted PD: {len(aic_list)}")
        aic_by_id = {a["id"]: a for a in aic_list}
        aic_map = await S.aic_to_wikidata(f, sorted(aic_by_id))
        considered["aic boosted public-domain"] = len(aic_by_id)
        dropped["aic: no Wikidata item with Commons image (AIC images block hotlinking)"] += len(set(aic_by_id) - set(aic_map))
        for aid, q in aic_map.items():
            if q not in cands:
                cands[q] = (0, "")
        items = sorted(cands.items(), key=lambda kv: (-kv[1][0], kv[0]))
        if args.limit:
            items = items[: args.limit * 2] + [(q, cands[q]) for q in list(aic_map.values())[: args.limit // 2] if q not in dict(items[: args.limit * 2])]
        ents = await wd.many([q for q, _ in items])
        # prewarm creators + linked entities in bulk
        linked = set()
        for q, _ in items:
            e = ents.get(q)
            for pid in ("P170", "P180", "P186", "P195", "P135", "P136", "P1071", "P495", "P31", "P2079"):
                linked.update(WD.ids(e, pid)[:8])
        await wd.many(linked)
        linked2 = set()
        for q in linked:
            e = wd.mem.get(q)
            for pid in ("P27", "P17", "P937", "P19"):
                linked2.update(WD.ids(e, pid)[:4])
        await wd.many(linked2, chunk=8)
        aic_qids = {q: aid for aid, q in aic_map.items()}
        # AIC records for famous Wikidata items that carry an AIC id (P4610)
        extra_aic = sorted({int(a) for q, (sl, _t) in items if (sl or 0) >= 8
                            for a in WD.strings(ents.get(q), "P4610")[:1] if a.isdigit()} - set(aic_by_id))
        for rec in await asyncio.gather(*(S.aic_object(f, a) for a in extra_aic)):
            if rec and rec.get("is_public_domain"):
                aic_by_id[rec["id"]] = rec
        met_extra: list[tuple[str, int, int]] = []
        for q, (sl, typ) in items:
            e = ents.get(q)
            considered["wikidata"] += 1
            if not e:
                dropped["wd: entity missing"] += 1
                continue
            met_ids_wd = [m for m in WD.strings(e, "P3634") if m.isdigit()]
            if met_ids_wd:
                mid = int(met_ids_wd[0])
                if mid in met_seen:
                    dropped["wd: duplicate of Met highlight"] += 1
                    continue
                met_extra.append((q, mid, sl))
                continue
            aic = None
            aic_ids = [a for a in WD.strings(e, "P4610") if a.isdigit()]
            if q in aic_qids:
                aic = aic_by_id.get(aic_qids[q])
            elif aic_ids:
                aic = aic_by_id.get(int(aic_ids[0]))
            r, why = await wd_raw(q, e, sl or e.get("sitelinks", 0), typ or "", wd, aic)
            if why:
                dropped[why] += 1
                continue
            raws.append(r)
        # Famous Met objects outside the highlights (incl. Modern & Contemporary): Met record if PD.
        log(f"wikidata items held by the Met: {len(met_extra)}")
        objs = await asyncio.gather(*(f.json(S.MET_OBJECT.format(mid)) for _, mid, _ in met_extra))
        for (q, mid, sl), o in zip(met_extra, objs):
            why = S.met_ok(o)
            if why or mid in met_seen:
                # fall back to the Commons image via Wikidata
                e = ents.get(q)
                r, why2 = await wd_raw(q, e, sl, cands.get(q, (0, ""))[1], wd, None)
                if why2:
                    dropped[why2] += 1
                    continue
                raws.append(r)
                continue
            met_seen.add(mid)
            r = S.met_raw(o)
            r["popularity"] = sl
            r["objectQid"] = r["objectQid"] or q
            raws.append(r)

    log(f"raw candidates: {len(raws)}")
    # prewarm Met-linked entities
    pre = set()
    for r in raws:
        pre.update(x for x in (r.get("objectQid"), r.get("makerQid")) if x)
        pre.update(t["qid"] for t in r.get("tags", []) if t.get("qid"))
    await wd.many(pre)
    pre2 = set()
    for q in pre:
        e = wd.mem.get(q)
        for pid in ("P180", "P186", "P136", "P135", "P31", "P2079", "P27", "P19", "P937"):
            pre2.update(WD.ids(e, pid)[:5])
    await wd.many(pre2, chunk=20)

    titles = set()
    for r in raws:
        me = wd.mem.get(r.get("makerQid")) if r.get("makerQid") else None
        if me and me.get("enwiki"):
            titles.add(me["enwiki"])
    await wd.extracts(titles)
    log(f"maker extracts: {len(titles)}")

    tcache: dict = {}
    sem = asyncio.Semaphore(48)
    done = 0

    async def one(r):
        nonlocal done
        async with sem:
            try:
                c, why = await build_case(r, wd, P, tcache)
            except Exception as ex:  # noqa: BLE001
                log(f"error on {r['id']}: {type(ex).__name__}: {ex}")
                c, why = None, f"error: {type(ex).__name__}"
            done += 1
            if done % 200 == 0:
                log(f"  built {done}/{len(raws)}  http={f.stats}")
            if c:
                c["_meta"]["highlight"] = r.get("isHighlight", False)
            return c, why

    results = await asyncio.gather(*(one(r) for r in raws))
    cases = []
    seen_ids = set()
    examples: dict = defaultdict(list)
    for (c, why), r in zip(results, raws):
        if c is None:
            dropped[why] += 1
            if len(examples[why]) < 40:
                h = r.get("hints", {})
                examples[why].append(f"{r['id']} | {r['title'][:60]} | culture={r.get('culture')!r} country={h.get('country')!r} city={h.get('city')!r} nat={h.get('nationality')!r} maker={r.get('makerName')!r}")
            continue
        if c["id"] in seen_ids:
            dropped["duplicate id"] += 1
            continue
        seen_ids.add(c["id"])
        cases.append(c)
    built_n = len(cases)
    canon: dict = {}
    for c in cases:
        mv = c["answer"].get("movement")
        if mv:
            canon.setdefault(fold(mv).replace("-", " "), Counter())[mv] += 1
    for c in cases:
        mv = c["answer"].get("movement")
        if mv:
            best = canon[fold(mv).replace("-", " ")].most_common(1)[0][0]
            c["answer"]["movement"] = re.sub(r"\s*\((culture or style|style)\)$", "", best)
    cases = balance(cases, dropped, args.target)
    cases.sort(key=lambda c: c["id"])
    for c in cases:
        c["_how"] = c["_meta"]["how"]

    today = dt.date.today().isoformat()
    n = 1
    out: Path = args.out
    if out.exists():
        try:
            old = json.loads(out.read_text())["version"]
            if old.startswith(today + "."):
                n = int(old.split(".")[-1]) + 1
        except (ValueError, KeyError, json.JSONDecodeError):
            pass
    clean = []
    for c in cases:
        c2 = {k: v for k, v in c.items() if not k.startswith("_")}
        clean.append(c2)
    pool = {"version": f"{today}.{n}", "built": dt.datetime.now(dt.UTC).isoformat(timespec="seconds").replace("+00:00", "Z"), "cases": clean}
    out.parent.mkdir(parents=True, exist_ok=True)
    data = json.dumps(pool, ensure_ascii=False, separators=(",", ":"))
    out.write_text(data)
    import gzip
    sizes = {"cases.json bytes": f"{len(data.encode()):,}", "gzipped": f"{len(gzip.compress(data.encode())):,}",
             "built before balancing": built_n}
    report_cases = {**pool, "cases": cases}
    write_report(out.parent / "report.md", report_cases, dropped, considered, sizes)
    # debug sidecar for inspection (not shipped)
    (out.parent / "debug.json").write_text(json.dumps([{"id": c["id"], **c["_meta"]} for c in cases], ensure_ascii=False, indent=0))
    (out.parent / "dropped_examples.txt").write_text(
        "\n".join(f"## {k}\n" + "\n".join(v) for k, v in examples.items()) + "\n")
    log(f"wrote {out} ({len(clean)} cases, {sizes}) http={f.stats} codes={f.codes}")
    log("dropped:", dict(dropped))
    await f.close()


if __name__ == "__main__":
    asyncio.run(main())
