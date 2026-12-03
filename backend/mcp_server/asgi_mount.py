"""Mount helpers: attach Streamable HTTP MCP onto the main FastAPI app (VPS).

Avoid Starlette Mount's 307 /mcp → /mcp/ redirect (Gemini rejects it, and
without proxy-headers the Location was http:// which breaks HTTPS).
"""
from __future__ import annotations

import os
from typing import Any, Callable


def _allow_unauthenticated() -> bool:
    try:
        from mcp_server.runtime_gate import gemini_allow

        return bool(gemini_allow())
    except Exception:  # noqa: BLE001
        return (os.environ.get("MCP_ALLOW_UNAUTHENTICATED") or "").strip().lower() in (
            "1",
            "true",
            "yes",
        )


def _mcp_enabled() -> bool:
    try:
        from mcp_server.runtime_gate import mcp_enabled

        return bool(mcp_enabled())
    except Exception:  # noqa: BLE001
        return (os.environ.get("MCP_ENABLED") or "1").strip().lower() in (
            "1",
            "true",
            "yes",
        )


def _expected_token() -> str:
    return (os.environ.get("MCP_API_TOKEN") or os.environ.get("MCP_TOKEN") or "").strip()


async def _reject(receive, send, *, status: int, body: bytes) -> None:
    more = True
    while more:
        event = await receive()
        more = bool(event.get("more_body"))
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [(b"content-type", b"application/json")],
        }
    )
    await send({"type": "http.response.body", "body": body})


class McpAuthASGI:
    """Runtime MCP enable + Gemini allow + Bearer MCP_API_TOKEN gate."""

    def __init__(self, app: Callable[..., Any]):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        if not _mcp_enabled():
            await _reject(
                receive,
                send,
                status=503,
                body=b'{"ok":false,"error":"MCP disabled by admin"}',
            )
            return

        if _allow_unauthenticated():
            await self.app(scope, receive, send)
            return

        expected = _expected_token()
        headers = {k.decode().lower(): v.decode() for k, v in scope.get("headers") or []}
        auth = headers.get("authorization", "")
        token = ""
        if auth.lower().startswith("bearer "):
            token = auth[7:].strip()
        if not token:
            token = headers.get("x-mcp-token", "").strip()

        if expected and token == expected:
            await self.app(scope, receive, send)
            return

        status = 401 if expected else 503
        body = (
            b'{"ok":false,"error":"Unauthorized MCP token (Gemini MCP disabled)"}'
            if expected
            else b'{"ok":false,"error":"MCP_API_TOKEN not configured / Gemini MCP disabled"}'
        )
        await _reject(receive, send, status=status, body=body)


class McpPathASGI:
    """Route /mcp and /mcp/* to FastMCP without trailing-slash 307."""

    PREFIX = "/mcp"

    def __init__(self, fastapi_app: Callable[..., Any], mcp_asgi: Callable[..., Any]):
        self.fastapi_app = fastapi_app
        self.mcp_asgi = mcp_asgi

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket"):
            path = scope.get("path") or ""
            if path == self.PREFIX or path.startswith(self.PREFIX + "/"):
                rest = path[len(self.PREFIX) :] or "/"
                if not rest.startswith("/"):
                    rest = "/" + rest
                new_scope = dict(scope)
                new_scope["path"] = rest
                root = scope.get("root_path") or ""
                new_scope["root_path"] = root + self.PREFIX
                await self.mcp_asgi(new_scope, receive, send)
                return
        await self.fastapi_app(scope, receive, send)

    def __getattr__(self, name: str):
        # uvicorn / FastAPI lifespan & state via wrapped app
        return getattr(self.fastapi_app, name)


def mount_mcp(app) -> Callable[..., Any]:
    """Wrap FastAPI so /mcp is Streamable HTTP. Returns ASGI app for uvicorn."""
    os.environ["MCP_STREAM_PATH"] = "/"
    from mcp_server import crm_client
    from mcp_server.server import mcp

    # Tools call CRM via in-process ASGI (not 127.0.0.1:8000 TCP — Gemini timeout fix)
    crm_client.bind_asgi_app(app)

    asgi = McpAuthASGI(mcp.streamable_http_app())
    wrapped = McpPathASGI(app, asgi)
    app.state.mcp = mcp
    app.state.mcp_mounted = True
    print("[mt-crm] MCP Streamable HTTP at /mcp (ASGI in-process CRM; Gemini: https://crmws.malwatrolley.com/mcp)")
    return wrapped
