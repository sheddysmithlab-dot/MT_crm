#!/usr/bin/env python3
"""Upload website/new_website-main/dist/ to Hostinger FTP (public_html/website).

Reads credentials from .env.ftp.website (gitignored).
Website FTP user is chrooted into public_html/website — use FTP_REMOTE_DIR=.

Usage:
  python scripts/ftp_deploy_website.py
"""
from __future__ import annotations

import os
import sys
from ftplib import FTP, error_perm
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCAL_DIR = ROOT / "website" / "new_website-main" / "dist"
ENV_FILE = ROOT / ".env.ftp.website"


def load_env(path: Path) -> dict[str, str]:
    data: dict[str, str] = {}
    if not path.is_file():
        raise SystemExit(f"Missing {path} — create it with FTP_HOST/USER/PASS/REMOTE_DIR")
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        data[key.strip()] = val.strip().strip('"').strip("'")
    return data


def ensure_cwd(ftp: FTP, remote_dir: str) -> None:
    ftp.cwd("/")
    cleaned = remote_dir.replace("\\", "/").strip().strip("/")
    if not cleaned or cleaned in (".", "/"):
        return
    for part in cleaned.split("/"):
        if not part or part == ".":
            continue
        try:
            ftp.cwd(part)
        except error_perm:
            try:
                ftp.mkd(part)
            except error_perm as e:
                print(f"  mkd {part}: {e}")
            ftp.cwd(part)


def ensure_subdir(ftp: FTP, name: str) -> None:
    try:
        ftp.cwd(name)
        ftp.cwd("..")
    except error_perm:
        ftp.mkd(name)


def upload_tree(ftp: FTP, local: Path, remote_base: str) -> tuple[int, int]:
    ensure_cwd(ftp, remote_base)
    uploaded = 0
    failed = 0

    for root, dirs, files in os.walk(local):
        rel = Path(root).relative_to(local).as_posix()
        ensure_cwd(ftp, remote_base)
        if rel != ".":
            for part in rel.split("/"):
                ensure_subdir(ftp, part)
                ftp.cwd(part)

        for d in dirs:
            ensure_subdir(ftp, d)

        for name in files:
            path = Path(root) / name
            size = path.stat().st_size
            print(f"PUT {rel}/{name} ({size:,} bytes)")
            try:
                with path.open("rb") as fh:
                    ftp.storbinary(f"STOR {name}", fh, blocksize=1024 * 256)
                uploaded += 1
            except Exception as e:
                print(f"  FAIL {name}: {e}")
                failed += 1

    return uploaded, failed


def main() -> None:
    env = load_env(ENV_FILE)
    host = env.get("FTP_HOST", "").replace("ftp://", "").rstrip("/")
    port = int(env.get("FTP_PORT", "21"))
    user = env["FTP_USER"]
    password = env["FTP_PASS"]
    remote = env.get("FTP_REMOTE_DIR", ".") or "."

    if not LOCAL_DIR.is_dir():
        raise SystemExit(f"Missing {LOCAL_DIR} — run npm run build in website/new_website-main first")

    print(f"FTP {host}:{port} -> {remote}")
    print(f"Local: {LOCAL_DIR}")

    ftp = FTP()
    ftp.connect(host, port, timeout=120)
    ftp.login(user, password)
    ftp.set_pasv(True)
    print("Logged in:", ftp.getwelcome().strip())
    print("PWD:", ftp.pwd())

    uploaded, failed = upload_tree(ftp, LOCAL_DIR, remote)
    try:
        ftp.quit()
    except Exception:
        ftp.close()

    print(f"Done. uploaded={uploaded} failed={failed}")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
