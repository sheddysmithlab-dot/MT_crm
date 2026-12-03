"""Live invalidate channel — clients reconnect and pull dirty rows via REST."""
from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query

from app.core.security import decode_access_token
from app.core.ws_manager import manager

logger = logging.getLogger("mtcrm.ws")
router = APIRouter()


@router.websocket("/ws")
async def live_ws(websocket: WebSocket, token: str | None = Query(None)):
    # Browsers cannot set Authorization on the WS handshake — use ?token=
    jwt = token or websocket.query_params.get("token") or ""
    payload = decode_access_token(jwt) if jwt else None
    user_id = str((payload or {}).get("sub") or "")
    if not user_id:
        await websocket.close(code=1008)
        return

    await manager.connect(websocket, user_id)
    try:
        await websocket.send_json(
            {
                "type": "connected",
                "user_id": user_id,
                "connections": manager.connection_count,
            }
        )
        while True:
            try:
                msg = await asyncio.wait_for(websocket.receive_text(), timeout=30.0)
            except asyncio.TimeoutError:
                # Keepalive — client may also send {"type":"ping"}
                await websocket.send_json({"type": "pong"})
                continue
            if not msg:
                continue
            low = msg.strip().lower()
            if low in ("ping", '"ping"', '{"type":"ping"}'):
                await websocket.send_json({"type": "pong"})
            elif "ping" in low:
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception as exc:  # noqa: BLE001
        logger.debug("ws loop ended: %s", exc)
    finally:
        await manager.disconnect(websocket)
