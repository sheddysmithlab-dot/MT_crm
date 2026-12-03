"""ASGI app: Streamable HTTP MCP + token auth + /health (for Gemini remote)."""
from __future__ import annotations

import os
from contextlib import asynccontextmanager

from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Mount, Route

from mcp_server.server import mcp


def _expected_mcp_token() -> str:
    return (os.environ.get("MCP_API_TOKEN") or os.environ.get("MCP_TOKEN") or "").strip()


class McpBearerAuthMiddleware(BaseHTTPMiddleware):
    """Require Authorization: Bearer <MCP_API_TOKEN> (or X-MCP-Token) on /mcp*."""

    async def dispatch(self, request: Request, call_next):
        path = request.url.path or ""
        if path in ("/health", "/healthz") or path.rstrip("/").endswith("/health"):
            return await call_next(request)
        if request.method == "OPTIONS":
            return await call_next(request)

        # Gemini web Connectors UI is OAuth Client ID/secret only (no Bearer header).
        # Set MCP_ALLOW_UNAUTHENTICATED=1 when exposing a secret tunnel URL to that UI.
        allow_anon = (os.environ.get("MCP_ALLOW_UNAUTHENTICATED") or "").strip() in (
            "1",
            "true",
            "yes",
        )
        expected = _expected_mcp_token()
        if allow_anon:
            return await call_next(request)

        if not expected:
            return JSONResponse(
                {
                    "ok": False,
                    "error": "MCP_API_TOKEN not configured on server (.env)",
                },
                status_code=503,
            )

        auth = request.headers.get("authorization") or ""
        token = ""
        if auth.lower().startswith("bearer "):
            token = auth[7:].strip()
        if not token:
            token = (request.headers.get("x-mcp-token") or "").strip()

        if token != expected:
            return JSONResponse(
                {"ok": False, "error": "Unauthorized — set Bearer MCP_API_TOKEN"},
                status_code=401,
            )
        return await call_next(request)


async def health(_: Request) -> Response:
    return JSONResponse(
        {
            "ok": True,
            "service": "malwa-crm-mcp",
            "transport": "streamable-http",
            "mcp_path": "/mcp",
        }
    )


@asynccontextmanager
async def lifespan(app: Starlette):
    async with mcp.session_manager.run():
        yield


def create_app() -> Starlette:
    mcp_asgi = mcp.streamable_http_app()
    return Starlette(
        routes=[
            Route("/health", health, methods=["GET"]),
            Route("/healthz", health, methods=["GET"]),
            Mount("/", app=mcp_asgi),
        ],
        middleware=[Middleware(McpBearerAuthMiddleware)],
        lifespan=lifespan,
    )


app = create_app()
