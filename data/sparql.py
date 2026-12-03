"""Wikidata Query Service queries for the 'famous works' spine.

WDQS is rate-limited (~1 request/minute for scripts right now), so we run a handful of
small queries that return only item + sitelink count; everything else comes from the
wbgetentities API (fast, batched) afterwards.
"""

from __future__ import annotations

from urllib.parse import urlencode

WDQS = "https://query.wikidata.org/sparql"

# (name, list of P31 classes, min sitelinks)
WORK_QUERIES: list[tuple[str, list[str], int]] = [
    ("paintings", ["Q3305213"], 8),
    ("sculpture", ["Q860861", "Q179700", "Q245117"], 6),
    ("graphic", ["Q11060274", "Q18218093", "Q15123870", "Q429785", "Q125191", "Q93184"], 4),
    ("murals", ["Q134194", "Q22669139", "Q184296", "Q133067", "Q1278452"], 6),
    ("prints", ["Q28913685", "Q18219090", "Q11835431", "Q429785", "Q15123870", "Q18218093",
                "Q11060274", "Q56055236", "Q125191"], 3),
]


def work_query_url(classes: list[str], min_sl: int) -> str:
    values = " ".join(f"wd:{c}" for c in classes)
    q = (
        "SELECT ?item ?sl ?t WHERE { VALUES ?t { " + values + " } "
        "?item wdt:P31 ?t; wdt:P18 ?img; wikibase:sitelinks ?sl . "
        f"FILTER(?sl >= {min_sl}) }}"
    )
    return WDQS + "?" + urlencode({"query": q, "format": "json"})


def aic_lookup_url(aic_ids: list[int]) -> str:
    values = " ".join(f'"{i}"' for i in sorted(aic_ids))
    q = (
        "SELECT ?item ?aic WHERE { VALUES ?aic { " + values + " } ?item wdt:P4610 ?aic . }"
    )
    return WDQS + "?" + urlencode({"query": q, "format": "json"})


def parse_items(body) -> list[tuple[str, int, str]]:
    out = []
    if not body:
        return out
    for b in body.get("results", {}).get("bindings", []):
        q = b["item"]["value"].rsplit("/", 1)[-1]
        sl = int(b.get("sl", {}).get("value", 0) or 0)
        t = b.get("t", {}).get("value", "").rsplit("/", 1)[-1]
        out.append((q, sl, t))
    return out
