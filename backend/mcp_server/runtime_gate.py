"""Runtime MCP gate — allow/disable Gemini MCP + JWT pause/revoke without redeploy.

Persists to MCP_RUNTIME_FILE (default /tmp/malwa_mcp_runtime.json).
Env vars remain the initial defaults; UI/API overrides win until file is cleared.
"""
from __future__ import annotations

import json
import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_lock = threading.RLock()

_DEFAULTS: dict[str, Any] = {
    "mcp_enabled": True,
    "gemini_allow": True,
    "allow_writes": True,
    "jwt_paused": False,
    "jwt_generation": 1,
    "updated_at": None,
    "updated_by": None,
}


def _env_truthy(name: str, default: str = "1") -> bool:
    return (os.environ.get(name) or default).strip().lower() in ("1", "true", "yes", "on")


def _runtime_path() -> Path:
    raw = (os.environ.get("MCP_RUNTIME_FILE") or "/tmp/malwa_mcp_runtime.json").strip()
    return Path(raw)


def _seed_from_env() -> dict[str, Any]:
    data = dict(_DEFAULTS)
    data["mcp_enabled"] = _env_truthy("MCP_ENABLED", "1")
    data["gemini_allow"] = _env_truthy("MCP_ALLOW_UNAUTHENTICATED", "1")
    data["allow_writes"] = _env_truthy("MCP_ALLOW_WRITES", "1")
    data["jwt_paused"] = _env_truthy("MCP_JWT_PAUSED", "0")
    try:
        data["jwt_generation"] = max(1, int(os.environ.get("MCP_JWT_GENERATION") or "1"))
    except ValueError:
        data["jwt_generation"] = 1
    return data


def _read_file() -> dict[str, Any]:
    path = _runtime_path()
    if not path.is_file():
        return _seed_from_env()
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            return _seed_from_env()
        merged = _seed_from_env()
        for key in _DEFAULTS:
            if key in raw:
                merged[key] = raw[key]
        try:
            merged["jwt_generation"] = max(1, int(merged.get("jwt_generation") or 1))
        except (TypeError, ValueError):
            merged["jwt_generation"] = 1
        for flag in ("mcp_enabled", "gemini_allow", "allow_writes", "jwt_paused"):
            merged[flag] = bool(merged.get(flag))
        return merged
    except Exception:  # noqa: BLE001
        return _seed_from_env()


def _write_file(data: dict[str, Any]) -> None:
    path = _runtime_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(path)


def get_config() -> dict[str, Any]:
    with _lock:
        return dict(_read_file())


def update_config(patch: dict[str, Any], *, updated_by: str | None = None) -> dict[str, Any]:
    with _lock:
        data = _read_file()
        if "mcp_enabled" in patch:
            data["mcp_enabled"] = bool(patch["mcp_enabled"])
        if "gemini_allow" in patch:
            data["gemini_allow"] = bool(patch["gemini_allow"])
        if "allow_writes" in patch:
            data["allow_writes"] = bool(patch["allow_writes"])
        if "jwt_paused" in patch:
            data["jwt_paused"] = bool(patch["jwt_paused"])
        data["updated_at"] = datetime.now(timezone.utc).isoformat()
        data["updated_by"] = updated_by
        _write_file(data)
        return dict(data)


def mcp_enabled() -> bool:
    return bool(get_config().get("mcp_enabled", True))


def gemini_allow() -> bool:
    """When True, Gemini web Connectors may call /mcp without Bearer token."""
    return bool(get_config().get("gemini_allow", True))


def allow_writes() -> bool:
    return bool(get_config().get("allow_writes", True))


def jwt_paused() -> bool:
    return bool(get_config().get("jwt_paused", False))


def jwt_generation() -> int:
    try:
        return max(1, int(get_config().get("jwt_generation") or 1))
    except (TypeError, ValueError):
        return 1


def pause_jwt(*, updated_by: str | None = None) -> dict[str, Any]:
    return update_config({"jwt_paused": True}, updated_by=updated_by)


def resume_jwt(*, updated_by: str | None = None) -> dict[str, Any]:
    return update_config({"jwt_paused": False}, updated_by=updated_by)


def revoke_jwt(*, updated_by: str | None = None) -> dict[str, Any]:
    """Bump generation + clear cached MCP service JWT; pause stays unchanged."""
    with _lock:
        data = _read_file()
        data["jwt_generation"] = max(1, int(data.get("jwt_generation") or 1)) + 1
        data["updated_at"] = datetime.now(timezone.utc).isoformat()
        data["updated_by"] = updated_by
        _write_file(data)
    try:
        from mcp_server import crm_client

        crm_client.clear_service_jwt_cache()
    except Exception:  # noqa: BLE001
        pass
    return get_config()


def public_status() -> dict[str, Any]:
    cfg = get_config()
    return {
        "mcp_enabled": bool(cfg.get("mcp_enabled")),
        "gemini_allow": bool(cfg.get("gemini_allow")),
        "allow_writes": bool(cfg.get("allow_writes")),
        "jwt_paused": bool(cfg.get("jwt_paused")),
        "jwt_generation": int(cfg.get("jwt_generation") or 1),
        "updated_at": cfg.get("updated_at"),
        "updated_by": cfg.get("updated_by"),
        "public_url": "https://crmws.malwatrolley.com/mcp",
    }
