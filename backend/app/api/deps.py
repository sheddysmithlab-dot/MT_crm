"""Auth dependencies with short-TTL in-process user cache."""
from __future__ import annotations

import time
import types
from threading import Lock
from typing import Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decode_access_token
from app.db.session import get_db
from app.db.models import User, Profile

bearer_scheme = HTTPBearer(auto_error=False)

_user_cache_lock = Lock()
_user_cache: dict[str, tuple[float, dict[str, Any]]] = {}


def invalidate_user_cache(user_id: str | None = None) -> None:
    with _user_cache_lock:
        if user_id is None:
            _user_cache.clear()
            return
        _user_cache.pop(str(user_id), None)


def _cache_get(user_id: str) -> dict[str, Any] | None:
    now = time.monotonic()
    with _user_cache_lock:
        entry = _user_cache.get(user_id)
        if not entry:
            return None
        expires, data = entry
        if expires < now:
            _user_cache.pop(user_id, None)
            return None
        return data


def _cache_set(user_id: str, data: dict[str, Any]) -> None:
    ttl = max(5, int(settings.AUTH_USER_CACHE_TTL))
    with _user_cache_lock:
        _user_cache[user_id] = (time.monotonic() + ttl, data)
        if len(_user_cache) > 2000:
            oldest = sorted(_user_cache.items(), key=lambda kv: kv[1][0])[:500]
            for key, _ in oldest:
                _user_cache.pop(key, None)


def _user_snapshot(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "username": getattr(user, "username", None),
        "name": getattr(user, "name", None),
        "role": getattr(user, "role", None),
        "status": user.status,
        "deleted_at": user.deleted_at,
        "phone": getattr(user, "phone", None),
    }


def _user_from_snapshot(snap: dict[str, Any]) -> Any:
    """Duck-typed user for Depends — avoids MySQL round-trip and ORM detach issues."""
    return types.SimpleNamespace(**snap)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if creds is None or not creds.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    payload = decode_access_token(creds.credentials)
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    # MCP service JWTs: no clock expiry — Pause / Revoke from Developer Mode only
    if payload.get("mcp"):
        try:
            from mcp_server.runtime_gate import jwt_generation, jwt_paused

            if jwt_paused():
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="MCP JWT paused by admin",
                )
            token_gen = int(payload.get("mcp_gen") or 0)
            current_gen = int(jwt_generation() or 1)
            if token_gen and token_gen < current_gen:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="MCP JWT revoked — remint required",
                )
        except HTTPException:
            raise
        except Exception:
            pass

    user_id = str(payload["sub"])
    snap = _cache_get(user_id)
    if snap is not None:
        if snap.get("deleted_at") is not None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
        if str(snap.get("status") or "").lower() not in ("active", "Active"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User inactive")
        return _user_from_snapshot(snap)  # type: ignore[return-value]

    user = db.get(User, user_id)
    if not user or user.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    if (user.status or "").lower() not in ("active", "Active"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User inactive")

    _cache_set(user_id, _user_snapshot(user))
    return user


def get_current_profile(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Profile | None:
    profile = db.get(Profile, user.id)
    if profile and profile.deleted_at is None:
        return profile
    profile = (
        db.query(Profile)
        .filter(Profile.user_id == user.id, Profile.deleted_at.is_(None))
        .first()
    )
    return profile
