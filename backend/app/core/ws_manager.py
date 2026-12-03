"""In-process WebSocket hub for live CRM invalidate events.

Single uvicorn worker is enough — Redis pub/sub can wrap publish_event later
if --workers > 1.
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import WebSocket

logger = logging.getLogger("mtcrm.ws")

_main_loop: asyncio.AbstractEventLoop | None = None


def bind_main_loop(loop: asyncio.AbstractEventLoop | None = None) -> None:
    """Call from FastAPI startup so sync route threads can publish safely."""
    global _main_loop
    _main_loop = loop or asyncio.get_event_loop()


class ConnectionManager:
    def __init__(self) -> None:
        # websocket → user_id
        self._clients: dict[WebSocket, str] = {}
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket, user_id: str) -> None:
        await websocket.accept()
        async with self._lock:
            self._clients[websocket] = str(user_id)
        logger.info("ws connected user=%s total=%s", user_id, len(self._clients))

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._clients.pop(websocket, None)

    @property
    def connection_count(self) -> int:
        return len(self._clients)

    async def broadcast(self, payload: dict[str, Any], *, skip_user_id: Optional[str] = None) -> int:
        raw = json.dumps(payload, default=str, ensure_ascii=False)
        dead: list[WebSocket] = []
        sent = 0
        async with self._lock:
            items = list(self._clients.items())
        for ws, uid in items:
            if skip_user_id and str(uid) == str(skip_user_id):
                continue
            try:
                await ws.send_text(raw)
                sent += 1
            except Exception:  # noqa: BLE001
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._clients.pop(ws, None)
        return sent


manager = ConnectionManager()


def publish_event(
    resource: str,
    operation: str,
    record_id: str,
    *,
    actor_user_id: Optional[str] = None,
    updated_at: Optional[str] = None,
    extra: Optional[dict[str, Any]] = None,
) -> None:
    """Broadcast from sync SQLAlchemy request threads (thread-safe)."""
    payload: dict[str, Any] = {
        "type": "resource.changed",
        "resource": resource,
        "operation": operation,
        "id": str(record_id) if record_id is not None else None,
        "updated_at": updated_at or datetime.now(timezone.utc).isoformat(),
        "actor_user_id": str(actor_user_id) if actor_user_id else None,
    }
    if extra:
        payload.update(extra)

    coro = manager.broadcast(payload, skip_user_id=actor_user_id)

    loop = _main_loop
    if loop is not None and loop.is_running():
        try:
            asyncio.run_coroutine_threadsafe(coro, loop)
            return
        except Exception as exc:  # noqa: BLE001
            logger.debug("ws publish via main loop failed: %s", exc)

    try:
        running = asyncio.get_running_loop()
        running.create_task(coro)
    except RuntimeError:
        try:
            asyncio.run(coro)
        except Exception as exc:  # noqa: BLE001
            logger.debug("ws publish failed: %s", exc)
