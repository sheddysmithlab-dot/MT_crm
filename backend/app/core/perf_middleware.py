"""Request timing + security headers middleware (no business-logic changes)."""
from __future__ import annotations

import logging
import time
from collections import deque
from threading import Lock
from typing import Deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.core.config import settings

logger = logging.getLogger("mtcrm.perf")

_recent_lock = Lock()
_recent: Deque[dict] = deque(maxlen=200)
_slow_count = 0
_total_count = 0
_total_ms = 0.0


def get_perf_stats() -> dict:
    with _recent_lock:
        samples = list(_recent)
        return {
            "total_requests": _total_count,
            "slow_requests": _slow_count,
            "avg_ms": round(_total_ms / _total_count, 2) if _total_count else 0,
            "threshold_ms": settings.PERF_SLOW_MS,
            "recent": samples[-20:],
        }


class PerformanceMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        global _slow_count, _total_count, _total_ms

        start = time.perf_counter()
        response: Response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start) * 1000.0

        path = request.url.path
        method = request.method
        status = response.status_code
        response.headers["X-Response-Time-Ms"] = f"{elapsed_ms:.1f}"

        # Skip noisy health probes from bridge
        if path.endswith("/health/live"):
            return response

        sample = {
            "method": method,
            "path": path,
            "status": status,
            "ms": round(elapsed_ms, 1),
        }
        with _recent_lock:
            _recent.append(sample)
            _total_count += 1
            _total_ms += elapsed_ms
            if elapsed_ms >= settings.PERF_SLOW_MS:
                _slow_count += 1

        if elapsed_ms >= settings.PERF_SLOW_MS:
            logger.warning(
                "slow_request method=%s path=%s status=%s duration_ms=%.1f",
                method,
                path,
                status,
                elapsed_ms,
            )
        elif settings.PERF_LOG_ALL:
            logger.info(
                "request method=%s path=%s status=%s duration_ms=%.1f",
                method,
                path,
                status,
                elapsed_ms,
            )

        return response


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response: Response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=()",
        )
        # Light CSP — SPA loads same-origin assets; avoid breaking inline Vite builds
        if settings.APP_ENV == "production":
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'self'; "
                "script-src 'self' 'unsafe-inline' 'unsafe-eval'; "
                "style-src 'self' 'unsafe-inline'; "
                "img-src 'self' data: blob: https:; "
                "font-src 'self' data:; "
                "connect-src 'self' https: http:; "
                "frame-ancestors 'self'",
            )
        return response
