"""Runtime connect/disconnect for Attendance Machine without editing .env.

Env ETIMEOFFICE_ENABLED is the default; UI Disconnect/Connect overrides via a
JSON file (persists on the uploads volume across container restarts).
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
    "connected": True,
    "updated_at": None,
    "updated_by": None,
}


def _env_truthy(name: str, default: str = "1") -> bool:
    return (os.environ.get(name) or default).strip().lower() in ("1", "true", "yes", "on")


def _runtime_path() -> Path:
    raw = (os.environ.get("ETIMEOFFICE_RUNTIME_FILE") or "").strip()
    if raw:
        return Path(raw)
    # Prefer writable uploads mount (docker-compose); fall back to /tmp
    for candidate in (
        Path("/app/uploads/etimeoffice_runtime.json"),
        Path("/tmp/etimeoffice_runtime.json"),
    ):
        try:
            candidate.parent.mkdir(parents=True, exist_ok=True)
            return candidate
        except OSError:
            continue
    return Path("/tmp/etimeoffice_runtime.json")


def _seed_from_env() -> dict[str, Any]:
    data = dict(_DEFAULTS)
    data["connected"] = _env_truthy("ETIMEOFFICE_ENABLED", "1")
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
        if "connected" in raw:
            merged["connected"] = bool(raw.get("connected"))
        # legacy key from early drafts
        elif "enabled" in raw:
            merged["connected"] = bool(raw.get("enabled"))
        merged["updated_at"] = raw.get("updated_at")
        merged["updated_by"] = raw.get("updated_by")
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


def is_connected() -> bool:
    """True when Attendance Machine is allowed to sync (UI connect + env default)."""
    return bool(get_config().get("connected", True))


def set_connected(connected: bool, *, updated_by: str | None = None) -> dict[str, Any]:
    with _lock:
        data = _read_file()
        data["connected"] = bool(connected)
        data["updated_at"] = datetime.now(timezone.utc).isoformat()
        data["updated_by"] = updated_by
        _write_file(data)
        return dict(data)


def disconnect(*, updated_by: str | None = None) -> dict[str, Any]:
    return set_connected(False, updated_by=updated_by)


def connect(*, updated_by: str | None = None) -> dict[str, Any]:
    return set_connected(True, updated_by=updated_by)


def public_status() -> dict[str, Any]:
    cfg = get_config()
    return {
        "connected": bool(cfg.get("connected", True)),
        "updated_at": cfg.get("updated_at"),
        "updated_by": cfg.get("updated_by"),
    }
