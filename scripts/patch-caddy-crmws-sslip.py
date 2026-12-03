#!/usr/bin/env python3
"""Ensure crmws hosts (malwatrolley + sslip interim) proxy to :8015."""
from pathlib import Path

CADDYFILE = Path("/docker/shared-edge/Caddyfile")
HOSTS = (
    "crmws.malwatrolley.com",
    "crmws.200.97.171.119.sslip.io",
)


def main() -> None:
    if not CADDYFILE.is_file():
        raise SystemExit(f"Missing {CADDYFILE}")
    text = CADDYFILE.read_text(encoding="utf-8")
    changed = False
    for host in HOSTS:
        if host in text:
            print(f"already patched: {host}")
            continue
        block = f"{host} {{\n\treverse_proxy 172.20.0.1:8015\n}}\n"
        text = text.rstrip() + "\n\n" + block
        changed = True
        print(f"added {host} → 172.20.0.1:8015")
    if changed:
        CADDYFILE.write_text(text.rstrip() + "\n", encoding="utf-8")
    print("Reload Caddy after this script.")


if __name__ == "__main__":
    main()
