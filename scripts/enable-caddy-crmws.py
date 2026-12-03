#!/usr/bin/env python3
"""Ensure crmws.malwatrolley.com reverse_proxies to host :8015 (shared-edge bridge)."""
from pathlib import Path

CADDYFILE = Path("/docker/shared-edge/Caddyfile")
HOST = "crmws.malwatrolley.com"
# shared-edge reaches published host ports via this bridge GW
UPSTREAM = "172.20.0.1:8015"
BLOCK = f"{HOST} {{\n\treverse_proxy {UPSTREAM}\n}}\n"


def main() -> None:
    if not CADDYFILE.is_file():
        raise SystemExit(f"Missing {CADDYFILE}")
    text = CADDYFILE.read_text(encoding="utf-8")
    # Drop deferred comment / old block / sslip interim optional keep
    lines = text.splitlines(True)
    out = []
    skip = False
    for line in lines:
        if "deferred until DNS" in line and "crmws.malwatrolley.com" in line:
            continue
        if line.startswith(f"{HOST} ") or line.startswith(f"{HOST}{{"):
            skip = True
            continue
        if skip:
            if line.strip() == "}":
                skip = False
            continue
        out.append(line)
    text = "".join(out)
    if HOST not in text:
        text = text.rstrip() + "\n\n" + BLOCK
        print(f"added {HOST} → {UPSTREAM}")
    else:
        print(f"{HOST} already present")
    CADDYFILE.write_text(text.rstrip() + "\n", encoding="utf-8")
    for line in CADDYFILE.read_text(encoding="utf-8").splitlines():
        if "crmws" in line or "sslip" in line:
            print(line)


if __name__ == "__main__":
    main()
