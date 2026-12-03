"""Redis cache helpers — graceful no-op when Redis is down or disabled."""
from __future__ import annotations

import json
import logging
from typing import Any, Optional

from app.core.config import settings

logger = logging.getLogger("mtcrm.cache")

_client = None
_client_failed = False


def _get_client():
    global _client, _client_failed
    if not settings.REDIS_ENABLED:
        return None
    if _client_failed:
        return None
    if _client is not None:
        return _client
    try:
        import redis

        _client = redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=1.5,
            socket_timeout=1.5,
        )
        _client.ping()
        return _client
    except Exception as exc:  # noqa: BLE001
        _client_failed = True
        logger.warning("redis unavailable — caching disabled: %s", exc)
        return None


def reset_redis_client() -> None:
    """Allow reconnect after transient failure (e.g. Redis started late)."""
    global _client, _client_failed
    _client = None
    _client_failed = False


def ping_redis() -> str:
    client = _get_client()
    if client is None:
        return "disabled" if not settings.REDIS_ENABLED else "unavailable"
    try:
        client.ping()
        return "ok"
    except Exception as exc:  # noqa: BLE001
        return f"error:{exc}"


def cache_get(key: str) -> Any | None:
    client = _get_client()
    if client is None:
        return None
    try:
        raw = client.get(key)
        if raw is None:
            return None
        return json.loads(raw)
    except Exception as exc:  # noqa: BLE001
        logger.debug("cache_get failed key=%s err=%s", key, exc)
        return None


def cache_set(key: str, value: Any, ttl: Optional[int] = None) -> bool:
    client = _get_client()
    if client is None:
        return False
    try:
        payload = json.dumps(value, default=str)
        client.setex(key, int(ttl or settings.CACHE_DEFAULT_TTL), payload)
        return True
    except Exception as exc:  # noqa: BLE001
        logger.debug("cache_set failed key=%s err=%s", key, exc)
        return False


def cache_delete(*keys: str) -> int:
    client = _get_client()
    if client is None or not keys:
        return 0
    try:
        return int(client.delete(*keys))
    except Exception as exc:  # noqa: BLE001
        logger.debug("cache_delete failed keys=%s err=%s", keys, exc)
        return 0


def cache_delete_prefix(prefix: str) -> int:
    """Delete keys matching prefix* (SCAN — safe for production)."""
    client = _get_client()
    if client is None or not prefix:
        return 0
    deleted = 0
    try:
        cursor = 0
        pattern = f"{prefix}*"
        while True:
            cursor, keys = client.scan(cursor=cursor, match=pattern, count=100)
            if keys:
                deleted += int(client.delete(*keys))
            if cursor == 0:
                break
        return deleted
    except Exception as exc:  # noqa: BLE001
        logger.debug("cache_delete_prefix failed prefix=%s err=%s", prefix, exc)
        return deleted


# --- Domain key helpers ---

def perm_key(user_id: str) -> str:
    return f"perm:{user_id}"


def settings_key(name: str = "all") -> str:
    return f"settings:{name}"


def master_key(name: str) -> str:
    return f"master:{name}"


def dashboard_key(start: str, end: str) -> str:
    return f"dashboard:agg:{start}:{end}"


def invalidate_on_resource_write(resource: str) -> None:
    """Broad invalidation when CRM data changes — correctness over precision."""
    r = (resource or "").lower()
    cache_delete_prefix("dashboard:agg:")
    if r in ("permissions", "roles", "profiles", "users", "crm_users"):
        cache_delete_prefix("perm:")
    if r in ("settings", "company", "company_details", "multipliers"):
        cache_delete_prefix("settings:")
    if r in (
        "inventory_categories",
        "inventory_items",
        "vehicle_brands",
        "cities",
        "rate_list_memory",
    ):
        cache_delete_prefix("master:")
