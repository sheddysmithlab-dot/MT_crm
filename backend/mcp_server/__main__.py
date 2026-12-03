"""Run remote MCP HTTP server.

  cd backend
  python -m mcp_server

Env: MCP_HOST (0.0.0.0), MCP_PORT (8016), MCP_API_TOKEN, CRM_API_BASE, CRM_JWT
"""
from __future__ import annotations

import os

import uvicorn
from dotenv import load_dotenv

from pathlib import Path

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
load_dotenv(Path(__file__).resolve().parent / ".env")


def main() -> None:
    host = os.environ.get("MCP_HOST", "0.0.0.0")
    port = int(os.environ.get("MCP_PORT", "8016"))
    uvicorn.run(
        "mcp_server.http_app:app",
        host=host,
        port=port,
        reload=False,
        log_level=os.environ.get("MCP_LOG_LEVEL", "info"),
    )


if __name__ == "__main__":
    main()
