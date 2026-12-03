"""Upload deploy/khategaon/ to Hostinger public_html/khategaon only.

Never touches public_html/crm or public_html/website.
"""
from __future__ import annotations

import os
import sys
from ftplib import FTP, error_perm
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCAL_DIR = ROOT / "deploy" / "khategaon"
ENV_FILE = ROOT / ".env.ftp"
REMOTE_DIR = "khategaon"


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


def ensure_subdir(ftp: FTP, name: str) -> None:
    try:
        ftp.cwd(name)
        ftp.cwd("..")
    except error_perm:
        ftp.mkd(name)


def upload_tree(ftp: FTP, local: Path) -> tuple[int, int]:
    uploaded = 0
    failed = 0
    ftp.cwd("/")
    ftp.cwd("public_html")
    ftp.cwd(REMOTE_DIR)
    if ftp.pwd().rstrip("/").split("/")[-1] != REMOTE_DIR:
        raise SystemExit(f"Refusing upload, cwd is {ftp.pwd()}")

    for root, dirs, files in os.walk(local):
        rel = Path(root).relative_to(local).as_posix()
        ftp.cwd("/")
        ftp.cwd("public_html")
        ftp.cwd(REMOTE_DIR)
        if rel != ".":
            for part in rel.split("/"):
                ensure_subdir(ftp, part)
                ftp.cwd(part)
        for d in dirs:
            ensure_subdir(ftp, d)
        for name in files:
            path = Path(root) / name
            print(f"PUT khategaon/{rel}/{name} ({path.stat().st_size:,} bytes)")
            try:
                with path.open("rb") as fh:
                    ftp.storbinary(f"STOR {name}", fh, blocksize=1024 * 256)
                uploaded += 1
            except Exception as e:
                print(f"  FAIL {name}: {e}")
                failed += 1
    return uploaded, failed


def main() -> None:
    if not LOCAL_DIR.is_dir():
        raise SystemExit(f"Missing {LOCAL_DIR}")
    env = load_env(ENV_FILE)
    ftp = FTP()
    ftp.connect(env["FTP_HOST"], int(env.get("FTP_PORT", "21")), timeout=180)
    ftp.login(env["FTP_USER"], env["FTP_PASS"])
    ftp.set_pasv(True)
    print("Logged in:", ftp.getwelcome().strip())
    uploaded, failed = upload_tree(ftp, LOCAL_DIR)
    try:
        ftp.quit()
    except Exception:
        ftp.close()
    print(f"Done. uploaded={uploaded} failed={failed} remote=public_html/{REMOTE_DIR}")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
