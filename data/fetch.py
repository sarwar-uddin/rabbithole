"""Polite async HTTP client with an on-disk cache keyed by URL hash.

Every successful (or definitively-missing, 404) response is stored under data/cache/,
so re-runs are instant and an interrupted build resumes where it stopped.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import random
from pathlib import Path
from urllib.parse import urlparse

import httpx

USER_AGENT = "RabbitHoleCaseBuilder/0.1 (https://sarwaruddin.com/rabbithole/; educational game) python-httpx"
CACHE_DIR = Path(__file__).resolve().parent / "cache"

# Concurrency per host family.
_LIMITS = {"met": 6, "wiki": 3, "sparql": 1, "other": 4}
# Minimum spacing between request starts per family (Wikimedia: 200 req/min per client, all sites).
_SPACING = {"met": 0.0, "wiki": 0.36, "sparql": 0.0, "other": 0.0}
# Seconds to hold the slot after a network request (WDQS is rate-limited to ~1 req/min).
_GAP = {"met": 0.05, "wiki": 0.0, "sparql": 62.0, "other": 0.1}


def _family(url: str) -> str:
    host = urlparse(url).hostname or ""
    if "metmuseum" in host:
        return "met"
    if host == "query.wikidata.org":
        return "sparql"
    if host.endswith("wikidata.org") or host.endswith("wikipedia.org") or host.endswith("wikimedia.org"):
        return "wiki"
    return "other"


class Fetcher:
    def __init__(self) -> None:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        self._sems = {k: asyncio.Semaphore(v) for k, v in _LIMITS.items()}
        self._client = httpx.AsyncClient(
            headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
            timeout=httpx.Timeout(connect=20.0, read=120.0, write=20.0, pool=None),
            follow_redirects=True,
            http2=False,
        )
        self._inflight: dict[str, asyncio.Future] = {}
        self._next: dict[str, float] = {}
        self._pace_lock: dict[str, asyncio.Lock] = {k: asyncio.Lock() for k in _LIMITS}
        self._pause_until: dict[str, float] = {}
        self.stats = {"cache": 0, "net": 0, "fail": 0}
        self.codes: dict = {}

    async def close(self) -> None:
        await self._client.aclose()

    def _path(self, url: str) -> Path:
        h = hashlib.sha1(url.encode()).hexdigest()
        return CACHE_DIR / h[:2] / f"{h}.json"

    async def json(self, url: str, cache: bool = True, attempts: int = 10):
        """GET url → parsed JSON, or None on 404 / permanent failure."""
        p = self._path(url) if cache else None
        if p is not None and p.exists():
            self.stats["cache"] += 1
            rec = json.loads(p.read_text())
            return rec.get("body")
        if url in self._inflight:
            return await self._inflight[url]
        fut = asyncio.get_running_loop().create_future()
        self._inflight[url] = fut
        try:
            body = await self._get(url, p, attempts)
            fut.set_result(body)
            return body
        except BaseException as e:  # noqa: BLE001
            fut.set_result(None)
            if isinstance(e, (KeyboardInterrupt, asyncio.CancelledError)):
                raise
            return None
        finally:
            self._inflight.pop(url, None)

    async def _get(self, url: str, p: Path | None, attempts: int = 10):
        sem = self._sems[_family(url)]
        delay = 1.0
        for attempt in range(attempts):
            fam = _family(url)
            async with sem:
                await self._pace(fam)
                try:
                    r = await self._client.get(url, headers=self._headers_for(url))
                except (httpx.TransportError, httpx.TimeoutException):
                    r = None
                # politeness gap while still holding the slot
                await asyncio.sleep(_GAP[fam])
            if r is not None and r.status_code == 200:
                try:
                    body = r.json()
                except ValueError:
                    # bot-wall HTML page served with 200: treat as transient
                    self.codes["html"] = self.codes.get("html", 0) + 1
                    r = None
                else:
                    self._store(p, url, body)
                    self.stats["net"] += 1
                    return body
            if r is not None and r.status_code in (400, 404, 410):
                self._store(p, url, None)
                self.stats["net"] += 1
                return None
            if r is not None:
                self.codes[r.status_code] = self.codes.get(r.status_code, 0) + 1
            # 429 / 5xx / 403 bot-wall / network: back off
            wait = delay
            if r is not None and "retry-after" in r.headers:
                try:
                    wait = max(wait, float(r.headers["retry-after"]))
                except ValueError:
                    pass
            if r is not None and r.status_code == 429:
                wait = max(wait, 5.0)
                # pause the whole family, not just this request
                loop = asyncio.get_running_loop()
                self._pause_until[fam] = max(self._pause_until.get(fam, 0), loop.time() + wait)
            await asyncio.sleep(wait + random.random())
            delay = min(delay * 2, 90)
        self.stats["fail"] += 1
        return None

    async def _pace(self, fam: str) -> None:
        loop = asyncio.get_running_loop()
        async with self._pace_lock[fam]:
            now = loop.time()
            start = max(now, self._next.get(fam, 0), self._pause_until.get(fam, 0))
            self._next[fam] = start + _SPACING[fam]
        if start > now:
            await asyncio.sleep(start - now)

    @staticmethod
    def _headers_for(url: str) -> dict:
        host = urlparse(url).hostname or ""
        if host == "query.wikidata.org":
            return {"Accept": "application/sparql-results+json"}
        if host == "api.artic.edu":
            # AIC's Cloudflare rejects UAs containing URLs / library names; it wants AIC-User-Agent.
            return {"AIC-User-Agent": "RabbitHoleCaseBuilder/0.1 (educational game)",
                    "User-Agent": "RabbitHoleCaseBuilder/0.1 (educational game)"}
        return {}

    def _store(self, p: Path | None, url: str, body) -> None:
        if p is None:
            return
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps({"url": url, "body": body}, ensure_ascii=False))
        tmp.replace(p)
