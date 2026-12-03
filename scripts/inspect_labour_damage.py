#!/usr/bin/env python3
"""Inspect crm_labour damage from eTimeOffice sync (created/updated today)."""
from __future__ import annotations

import json
import re
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

ROOT = Path(__file__).resolve().parents[1]


def conn():
    text = (ROOT / "backend" / ".env").read_text(encoding="utf-8")
    m = re.search(r"^DATABASE_URL=(.+)$", text, re.M)
    raw = m.group(1).strip().strip('"').strip("'").replace("mysql+pymysql://", "mysql://")
    p = urlparse(raw)
    return pymysql.connect(
        host=p.hostname,
        port=p.port or 3306,
        user=unquote(p.username or ""),
        password=unquote(p.password or ""),
        database=(p.path or "/").lstrip("/").split("?")[0],
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
    )


def main():
    c = conn()
    cur = c.cursor()
    cur.execute(
        """
        SELECT id, name, code, skill_type, daily_rate, hourly_rate, status,
               notes, data_json, created_at, updated_at, deleted_at
        FROM crm_labour
        ORDER BY updated_at DESC
        """
    )
    rows = cur.fetchall()
    print("labour_total", len(rows))
    print("labour_active", sum(1 for r in rows if not r.get("deleted_at")))

    auto = []
    eto_src = []
    touched_today = []
    for r in rows:
        dj = r.get("data_json") or {}
        if isinstance(dj, str):
            try:
                dj = json.loads(dj)
            except Exception:
                dj = {}
        notes = r.get("notes") or ""
        src = (dj.get("source") if isinstance(dj, dict) else None) or ""
        created = str(r.get("created_at") or "")
        updated = str(r.get("updated_at") or "")
        if "Auto-created from attendance machine" in notes or src == "etimeoffice":
            eto_src.append(r)
        if "Auto-created from attendance machine" in notes:
            auto.append(r)
        if created.startswith("2026-11-05") or updated.startswith("2026-11-05") or created.startswith("2026-11-04") or updated.startswith("2026-11-04"):
            # Nov 4-5 window (IST day may be UTC previous)
            touched_today.append(
                {
                    "id": r["id"],
                    "name": r["name"],
                    "code": r["code"],
                    "daily_rate": r["daily_rate"],
                    "created_at": created,
                    "updated_at": updated,
                    "deleted_at": str(r.get("deleted_at") or ""),
                    "auto": "Auto-created" in notes,
                    "source": src,
                }
            )

    print("auto_created_notes", len(auto))
    print("eto_source_or_auto", len(eto_src))
    print("touched_nov4_or_5", len(touched_today))
    print("--- touched sample ---")
    for t in touched_today[:40]:
        print(json.dumps(t, default=str))
    print("--- all active labour ---")
    for r in rows:
        if r.get("deleted_at"):
            continue
        dj = r.get("data_json") or {}
        if isinstance(dj, str):
            try:
                dj = json.loads(dj)
            except Exception:
                dj = {}
        print(
            json.dumps(
                {
                    "id": r["id"],
                    "name": r["name"],
                    "code": r["code"],
                    "daily_rate": float(r["daily_rate"] or 0),
                    "skill": r["skill_type"],
                    "updated_at": str(r.get("updated_at")),
                    "source": (dj or {}).get("source") if isinstance(dj, dict) else None,
                    "notes": (r.get("notes") or "")[:80],
                },
                default=str,
            )
        )
    cur.close()
    c.close()


if __name__ == "__main__":
    main()
