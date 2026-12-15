"""Small in-memory sliding-window rate limiter (per client IP, per bucket).

Adequate for a single-process research deployment; put a shared limiter
(e.g. at the reverse proxy) in front of a multi-worker one.
"""
from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request


class RateLimiter:
    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)

    def check(self, request: Request, bucket: str, limit: int, window_seconds: float = 60.0) -> None:
        client = request.client.host if request.client else "unknown"
        now = time.monotonic()
        hits = self._hits[(bucket, client)]
        while hits and now - hits[0] > window_seconds:
            hits.popleft()
        if len(hits) >= limit:
            raise HTTPException(status_code=429, detail="Too many requests. Please wait a minute and try again.",
                                headers={"Retry-After": str(int(window_seconds))})
        hits.append(now)

    def reset(self) -> None:
        self._hits.clear()


limiter = RateLimiter()
