#!/usr/bin/env python3
"""Soft-delete machine-synced labour_attendance rows (source=etimeoffice)."""
from __future__ import annotations

import re
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / "backend" / ".env"


def load_database_url() -> str:
    text = ENV.read_text(encoding="utf-8")
    m = re.search(r"^DATABASE_URL=(.+)$", text, re.M)
    if not m:
        raise SystemExit("DATABASE_URL missing in backend/.env")
    return m.group(1).strip().strip('"').strip("'")


def main() -> int:
    raw = load_database_url().replace("mysql+pymysql://", "mysql://")
    p = urlparse(raw)
    db_name = (p.path or "/").lstrip("/").split("?")[0]
    conn = pymysql.connect(
        host=p.hostname,
        port=p.port or 3306,
        user=unquote(p.username or ""),
        password=unquote(p.password or ""),
        database=db_name,
        charset="utf8mb4",
        connect_timeout=30,
        read_timeout=180,
        write_timeout=180,
        autocommit=False,
    )
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM crm_labour_attendance WHERE deleted_at IS NULL")
    print("active_total", cur.fetchone()[0])

    # Never touch CRM manual rows (Quick marked / empty machine notes)
    where_eto = """
      deleted_at IS NULL
      AND COALESCE(notes, '') NOT LIKE 'Quick marked%%'
      AND (
        notes LIKE 'eTimeOffice%%'
        OR JSON_UNQUOTE(JSON_EXTRACT(data_json, '$.source')) = 'etimeoffice'
        OR CAST(data_json AS CHAR) LIKE '%%\"source\": \"etimeoffice\"%%'
        OR CAST(data_json AS CHAR) LIKE '%%\"source\":\"etimeoffice\"%%'
      )
    """
    cur.execute(f"SELECT COUNT(*) FROM crm_labour_attendance WHERE {where_eto}")
    print("etimeoffice_active", cur.fetchone()[0])

    cur.execute(
        f"""
        UPDATE crm_labour_attendance
        SET deleted_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP()
        WHERE {where_eto}
        """
    )
    print("soft_deleted", cur.rowcount)
    conn.commit()

    cur.execute("SELECT COUNT(*) FROM crm_labour_attendance WHERE deleted_at IS NULL")
    print("active_remaining", cur.fetchone()[0])
    cur.execute(
        "SELECT COUNT(*) FROM crm_labour_attendance WHERE deleted_at IS NULL AND "
        "JSON_UNQUOTE(JSON_EXTRACT(data_json, '$.source')) = 'etimeoffice'"
    )
    print("etimeoffice_remaining", cur.fetchone()[0])
    cur.close()
    conn.close()
    print("OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
