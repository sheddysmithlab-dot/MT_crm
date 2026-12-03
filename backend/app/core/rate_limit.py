"""Simple in-process rate limiter (per worker)."""
from __future__ import annotations

import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import HTTPException, Request, status

from app.core.config import settings

_lock = Lock()
_buckets: dict[str, deque[float]] = defaultdict(deque)


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for") or request.headers.get("x-real-ip")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host or "unknown"
    return "unknown"


def enforce_rate_limit(
    key: str,
    *,
    limit: int | None = None,
    window_sec: int | None = None,
) -> None:
    lim = int(limit if limit is not None else settings.LOGIN_RATE_LIMIT)
    window = int(window_sec if window_sec is not None else settings.LOGIN_RATE_WINDOW_SEC)
    now = time.monotonic()
    with _lock:
        q = _buckets[key]
        while q and (now - q[0]) > window:
            q.popleft()
        if len(q) >= lim:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again shortly.",
            )
        q.append(now)
