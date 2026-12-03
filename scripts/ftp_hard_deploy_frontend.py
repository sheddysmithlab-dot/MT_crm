#!/usr/bin/env python3
"""Hard-reset remote CRM frontend assets, then upload deploy/crm/ via FTP."""
from __future__ import annotations

import os
import re
import socket
import sys
from ftplib import FTP, error_perm, error_reply
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCAL_DIR = ROOT / "deploy" / "crm"
ENV_FILE = ROOT / ".env.ftp"


class FTPHostinger(FTP):
    """Hostinger sometimes answers PASV with EPSV-style 229 — accept both."""

    def makepasv(self):
        if self.af == socket.AF_INET:
            try:
                return super().makepasv()
            except error_reply as exc:
                resp = str(exc).split(None, 1)[-1] if str(exc) else ""
                # e.g. 229 Extended Passive Mode Entered (|||2317|)
                m = re.search(r"\(\|\|\|(\d+)\|\)", resp)
                if not m:
                    raise
                return self.host, int(m.group(1))
        return super().makepasv()


def load_env(path: Path) -> dict[str, str]:
    data: dict[str, str] = {}
    if not path.is_file():
        raise SystemExit(f"Missing {path}")
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        data[key.strip()] = val.strip().strip('"').strip("'")
    return data


def ensure_cwd(ftp: FTP, remote_dir: str) -> None:
    ftp.cwd("/")
    for part in remote_dir.replace("\\", "/").strip("/").split("/"):
        if not part:
            continue
        try:
            ftp.cwd(part)
        except error_perm:
            try:
                ftp.mkd(part)
            except error_perm as e:
                print(f"  mkd {part}: {e}")
            ftp.cwd(part)


def list_names(ftp: FTP) -> list[str]:
    try:
        return ftp.nlst()
    except error_perm:
        return []


def delete_tree(ftp: FTP, name: str) -> int:
    """Recursively delete a file or directory from current cwd. Returns count."""
    deleted = 0
    try:
        ftp.delete(name)
        print(f"DEL {name}")
        return 1
    except error_perm:
        pass
    try:
        ftp.cwd(name)
    except error_perm:
        print(f"SKIP {name} (cannot delete)")
        return 0
    for child in list_names(ftp):
        if child in (".", ".."):
            continue
        # nlst may return paths — use basename
        base = child.split("/")[-1]
        if base in (".", "..", name):
            continue
        deleted += delete_tree(ftp, base)
    ftp.cwd("..")
    try:
        ftp.rmd(name)
        print(f"RMDIR {name}")
        deleted += 1
    except error_perm as e:
        print(f"RMDIR fail {name}: {e}")
    return deleted


def hard_clear_remote(ftp: FTP, remote_base: str) -> None:
    ensure_cwd(ftp, remote_base)
    names = list_names(ftp)
    # Wipe deploy artifacts so stale hashed assets cannot linger
    targets = [n for n in names if n not in (".", "..")]
    # Prefer wiping assets/ entirely + known root files
    print(f"Hard clear in {remote_base}: {len(targets)} entries")
    for name in targets:
        base = name.split("/")[-1]
        if base.startswith("."):
            continue
        delete_tree(ftp, base)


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
    remote = env.get("FTP_REMOTE_DIR", "public_html/crm")

    if not LOCAL_DIR.is_dir():
        raise SystemExit(f"Missing {LOCAL_DIR}")

    print(f"HARD RESET FTP {host}:{port} -> {remote}")
    ftp = FTPHostinger()
    ftp.connect(host, port, timeout=120)
    ftp.login(user, password)
    ftp.af = socket.AF_INET
    ftp.set_pasv(True)
    print("Logged in")

    hard_clear_remote(ftp, remote)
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
