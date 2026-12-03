"""Wikidata / Wikipedia helpers on top of the caching Fetcher."""

from __future__ import annotations

import asyncio
import hashlib
import json
import math
import re
from pathlib import Path
from urllib.parse import quote, urlencode

from fetch import CACHE_DIR, Fetcher

WD_API = "https://www.wikidata.org/w/api.php"
WP_API = "https://en.wikipedia.org/w/api.php"
WP_REST = "https://en.wikipedia.org/api/rest_v1/page/summary/"

ENTITY_DIR = CACHE_DIR / "entities"

# P31 classes that mean "a country-like polity".
COUNTRY_CLASSES = {
    "Q6256", "Q3624078", "Q3024240", "Q7275", "Q1763527", "Q417175", "Q48349", "Q1250464",
    "Q15634554", "Q1520223", "Q133311", "Q164950", "Q1307214", "Q28171280", "Q859563",
    "Q112099", "Q10711424", "Q50068795", "Q2577883", "Q15642541", "Q45382", "Q99541706",
}
# P31 classes that mean "a big vague area".
REGION_CLASSES = {
    "Q82794", "Q1620908", "Q5107", "Q33837", "Q34763", "Q46395", "Q205895",
    "Q271669", "Q1970725", "Q1197685", "Q2221906", "Q19953632",
}
SETTLEMENT_CLASSES = {
    "Q515", "Q1549591", "Q3957", "Q532", "Q5119", "Q486972", "Q484170", "Q747074", "Q1093829",
    "Q262166", "Q42744322", "Q1637706", "Q15661340", "Q839954", "Q200250", "Q5123999",
    "Q1187811", "Q2039348", "Q3184121", "Q7930989", "Q1115575", "Q13218690", "Q2974842",
    "Q1907114", "Q174844", "Q15974307", "Q902814", "Q1640628",
}


class WD:
    def __init__(self, f: Fetcher) -> None:
        self.f = f
        self.mem: dict[str, dict | None] = {}
        ENTITY_DIR.mkdir(parents=True, exist_ok=True)
        self._locks: dict[str, asyncio.Lock] = {}
        self.ext: dict[str, str | None] = {}

    # ── entities ──────────────────────────────────────────────────────────
    def _epath(self, q: str) -> Path:
        return ENTITY_DIR / q[-2:] / f"{q}.json"

    def _load(self, q: str) -> bool:
        if q in self.mem:
            return True
        p = self._epath(q)
        if p.exists():
            self.mem[q] = json.loads(p.read_text())
            return True
        return False

    def _save(self, q: str, ent: dict | None) -> None:
        p = self._epath(q)
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(ent, ensure_ascii=False))
        tmp.replace(p)
        self.mem[q] = ent

    @staticmethod
    def _slim(ent: dict) -> dict:
        """Keep only what we use: en label/aliases/description, claims (mainsnak values +
        a few qualifiers), sitelink count and enwiki title."""
        claims = {}
        for pid, stmts in (ent.get("claims") or {}).items():
            out = []
            for s in stmts:
                if s.get("rank") == "deprecated":
                    continue
                ms = s.get("mainsnak", {})
                if ms.get("snaktype") != "value":
                    out.append({"v": None, "r": s.get("rank"), "some": ms.get("snaktype")})
                    continue
                dv = ms.get("datavalue", {})
                v = dv.get("value")
                if isinstance(v, dict) and "id" in v:
                    v = v["id"]
                elif isinstance(v, dict) and "text" in v and "language" in v:
                    if v.get("language") != "en":
                        continue
                    v = v["text"]
                rec = {"v": v, "r": s.get("rank")}
                qual = {}
                for qp in ("P580", "P582", "P585", "P1319", "P1326", "P1480"):
                    for qs in (s.get("qualifiers") or {}).get(qp, []):
                        qv = qs.get("datavalue", {}).get("value")
                        if isinstance(qv, dict) and "id" in qv:
                            qv = qv["id"]
                        qual[qp] = qv
                if qual:
                    rec["q"] = qual
                out.append(rec)
            if out:
                claims[pid] = out
        sl = ent.get("sitelinks") or {}
        return {
            "id": ent.get("id"),
            "label": (ent.get("labels") or {}).get("en", {}).get("value"),
            "desc": (ent.get("descriptions") or {}).get("en", {}).get("value"),
            "aliases": [a["value"] for a in (ent.get("aliases") or {}).get("en", [])],
            "claims": claims,
            "sitelinks": len(sl),
            "enwiki": (sl.get("enwiki") or {}).get("title"),
        }

    async def many(self, qids, chunk: int = 50) -> dict[str, dict | None]:
        qids = sorted({q for q in qids if q and re.fullmatch(r"Q\d+", q)})
        missing = [q for q in qids if not self._load(q)]
        chunks = [missing[i : i + chunk] for i in range(0, len(missing), chunk)]

        async def fetch_chunk(ch: list[str]) -> None:
            url = WD_API + "?" + urlencode({
                "action": "wbgetentities", "ids": "|".join(ch),
                "props": "labels|aliases|descriptions|claims|sitelinks",
                "languages": "en", "format": "json",
            })
            body = await self.f.json(url, cache=False, attempts=3 if len(ch) > 1 else 10)
            if (body is None or "entities" not in body) and len(ch) > 1:
                # big entities (countries) can make a batch time out: split and retry
                mid = len(ch) // 2
                await fetch_chunk(ch[:mid])
                await fetch_chunk(ch[mid:])
                return
            if body is None or "entities" not in body:
                return  # transient; leave unresolved (not saved) so a rerun retries
            ents = body["entities"]
            for q in ch:
                e = ents.get(q)
                if e is None or "missing" in e:
                    self._save(q, None)
                    continue
                # follow redirects: wbgetentities returns the target under the old id key
                self._save(q, self._slim(e))

        await asyncio.gather(*(fetch_chunk(c) for c in chunks))
        return {q: self.mem.get(q) for q in qids}

    async def get(self, q: str | None) -> dict | None:
        if not q:
            return None
        if self._load(q):
            return self.mem[q]
        r = await self.many([q], chunk=1)
        return r.get(q)

    # ── claim helpers ─────────────────────────────────────────────────────
    @staticmethod
    def stmts(ent: dict | None, pid: str) -> list[dict]:
        if not ent:
            return []
        ss = ent["claims"].get(pid, [])
        pref = [s for s in ss if s.get("r") == "preferred"]
        return pref + [s for s in ss if s.get("r") != "preferred"]

    @classmethod
    def ids(cls, ent: dict | None, pid: str) -> list[str]:
        return [s["v"] for s in cls.stmts(ent, pid) if isinstance(s.get("v"), str) and s["v"].startswith("Q")]

    @classmethod
    def strings(cls, ent: dict | None, pid: str) -> list[str]:
        return [s["v"] for s in cls.stmts(ent, pid) if isinstance(s.get("v"), str)]

    @classmethod
    def coord(cls, ent: dict | None) -> tuple[float, float] | None:
        for s in cls.stmts(ent, "P625"):
            v = s.get("v")
            if isinstance(v, dict) and "latitude" in v:
                globe = v.get("globe", "")
                if globe and not globe.endswith("Q2"):
                    continue
                lat, lon = float(v["latitude"]), float(v["longitude"])
                if -90 <= lat <= 90 and -180 <= lon <= 180 and not (abs(lat) < 0.01 and abs(lon) < 0.01):
                    return (round(lat, 4), round(lon, 4))
        return None

    @staticmethod
    def label(ent: dict | None) -> str | None:
        return ent.get("label") if ent else None

    # ── search ────────────────────────────────────────────────────────────
    async def search(self, text: str, limit: int = 7) -> list[dict]:
        text = text.strip()
        if not text:
            return []
        url = WD_API + "?" + urlencode({
            "action": "wbsearchentities", "search": text, "language": "en",
            "uselang": "en", "type": "item", "limit": str(limit), "format": "json",
        })
        body = await self.f.json(url)
        return (body or {}).get("search", []) or []

    # ── wikipedia ─────────────────────────────────────────────────────────
    async def summary(self, title: str | None) -> dict | None:
        if not title:
            return None
        url = WP_REST + quote(title.replace(" ", "_"), safe="")
        return await self.f.json(url)

    async def extracts(self, titles) -> dict[str, str | None]:
        """Plain-text intro extracts for many enwiki titles (20 per request), cached per title."""
        titles = sorted({t for t in titles if t})
        d = CACHE_DIR / "extracts"
        d.mkdir(parents=True, exist_ok=True)
        out: dict[str, str | None] = {}
        missing = []
        for t in titles:
            if t in self.ext:
                out[t] = self.ext[t]
                continue
            p = d / (hashlib.sha1(t.encode()).hexdigest() + ".json")
            if p.exists():
                self.ext[t] = out[t] = json.loads(p.read_text())
            else:
                missing.append(t)

        async def chunk(ch):
            url = WP_API + "?" + urlencode({
                "action": "query", "prop": "extracts", "exintro": "1", "explaintext": "1",
                "exlimit": "20", "redirects": "1", "titles": "|".join(ch), "format": "json",
            })
            body = await self.f.json(url, cache=False)
            if not body or "query" not in body:
                return
            q = body["query"]
            back = {}
            for n in q.get("normalized", []) or []:
                back[n["to"]] = n["from"]
            for rd in q.get("redirects", []) or []:
                back[rd["to"]] = back.get(rd["from"], rd["from"])
            got = {}
            for pg in (q.get("pages") or {}).values():
                t = pg.get("title")
                orig = back.get(t, t)
                got[orig] = pg.get("extract")
            for t in ch:
                val = got.get(t) or got.get(t.replace("_", " "))
                p = d / (hashlib.sha1(t.encode()).hexdigest() + ".json")
                p.write_text(json.dumps(val, ensure_ascii=False))
                self.ext[t] = out[t] = val

        await asyncio.gather(*(chunk(missing[i:i + 20]) for i in range(0, len(missing), 20)))
        return out

    async def wp_search(self, text: str, limit: int = 5) -> list[dict]:
        url = WP_API + "?" + urlencode({
            "action": "query", "list": "search", "srsearch": text, "srlimit": str(limit),
            "format": "json",
        })
        body = await self.f.json(url)
        return ((body or {}).get("query") or {}).get("search", []) or []


def haversine(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    d = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371 * 2 * math.asin(min(1, math.sqrt(d)))


def wd_time_year(v) -> tuple[int, int, int] | None:
    """Wikidata time value → (year, precision, raw_year)."""
    if not isinstance(v, dict) or "time" not in v:
        return None
    m = re.match(r"([+-])(\d+)-", v["time"])
    if not m:
        return None
    y = int(m.group(2)) * (-1 if m.group(1) == "-" else 1)
    return (y, int(v.get("precision", 9)), y)
