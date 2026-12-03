#!/usr/bin/env python3
"""Add crmws.malwatrolley.com → VPS :8015 on the shared-edge Caddyfile.

Run ON the VPS (where /docker/shared-edge/Caddyfile lives), then reload Caddy.

DNS prerequisite: crmws.malwatrolley.com A record → 200.97.171.119

Usage:
  python scripts/patch-caddy-crmws.py
  # then: docker exec <caddy> caddy reload --config /etc/caddy/Caddyfile
"""
from __future__ import annotations

from pathlib import Path

CADDYFILE = Path("/docker/shared-edge/Caddyfile")
HOST = "crmws.malwatrolley.com"
BLOCK = (
    f"{HOST} {{\n"
    "\treverse_proxy 172.20.0.1:8015\n"
    "}\n"
)


def main() -> None:
    if not CADDYFILE.is_file():
        raise SystemExit(f"Missing {CADDYFILE}")
    text = CADDYFILE.read_text(encoding="utf-8")
    if HOST in text:
        print(f"already patched: {HOST}")
        return
    # Append a dedicated TLS host so browsers can use wss:// without the PHP bridge.
    updated = text.rstrip() + "\n\n" + BLOCK
    CADDYFILE.write_text(updated + "\n", encoding="utf-8")
    print(f"added {HOST} → 172.20.0.1:8015")
    print("Reload Caddy, then test: wss://crmws.malwatrolley.com/api/ws?token=JWT")
    print("Note: shared-edge reaches host-published :8015 via 172.20.0.1 (not 172.17.0.1).")


if __name__ == "__main__":
    main()
