#!/usr/bin/env python3
"""
Restore crm_labour after eTimeOffice disturbance.

Strategy (no Hostinger PITR dump available for last night):
1. Soft-delete employees auto-created by machine sync today
2. Undelete real employees soft-deleted during the incident window
3. Restore name/phone/skill/rates from local golden backup for matching IDs
4. Keep machine emp `code` only when it already existed on a real (non-auto) row
5. Strip etimeoffice overwrite markers from data_json for restored rows
"""
from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

ROOT = Path(__file__).resolve().parents[1]
BACKUP = Path(r"C:\malwa-crm\Data_base\malwa-crm-backup-2026-07-24T05-13-26-375Z.json")
LABOUR_JSON = Path(r"C:\malwa-crm\Data_base\labour\labour.json")


def db_conn():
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
        autocommit=False,
    )


def load_backup_labour() -> dict[str, dict]:
    by_id: dict[str, dict] = {}
    if BACKUP.exists():
        data = json.loads(BACKUP.read_text(encoding="utf-8"))
        for row in data.get("labour") or []:
            rid = str(row.get("id") or "").strip()
            if rid:
                by_id[rid] = row
    if LABOUR_JSON.exists():
        raw = json.loads(LABOUR_JSON.read_text(encoding="utf-8"))
        rows = raw if isinstance(raw, list) else []
        for row in rows:
            rid = str(row.get("id") or "").strip()
            if not rid:
                continue
            # Prefer file values when present (slightly newer for some rates)
            prev = by_id.get(rid, {})
            merged = {**prev, **{k: v for k, v in row.items() if v not in (None, "")}}
            by_id[rid] = merged
    return by_id


def parse_dj(val):
    if isinstance(val, dict):
        return dict(val)
    if isinstance(val, str) and val.strip():
        try:
            parsed = json.loads(val)
            return dict(parsed) if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


def main() -> int:
    golden = load_backup_labour()
    print("golden_labour", len(golden))
    conn = db_conn()
    cur = conn.cursor()
    cur.execute("SELECT * FROM crm_labour")
    rows = cur.fetchall()
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    soft_deleted_auto = 0
    undeleted = 0
    restored_fields = 0

    for r in rows:
        rid = r["id"]
        notes = r.get("notes") or ""
        dj = parse_dj(r.get("data_json"))
        is_auto = "Auto-created from attendance machine" in notes or (
            dj.get("source") == "etimeoffice" and "Auto-created" in notes
        )
        # Also treat zero-rate Attendance Machine skill created today as auto junk
        created = str(r.get("created_at") or "")
        if (
            not is_auto
            and dj.get("source") == "etimeoffice"
            and (r.get("skill_type") or "") == "Attendance Machine"
            and created.startswith("2026-11-05")
            and float(r.get("daily_rate") or 0) == 0
        ):
            is_auto = True

        if is_auto and not r.get("deleted_at"):
            cur.execute(
                "UPDATE crm_labour SET deleted_at=%s, updated_at=%s WHERE id=%s",
                (now, now, rid),
            )
            soft_deleted_auto += 1
            continue

        # Undelete real employees removed during incident
        if r.get("deleted_at") and not is_auto:
            deleted_at = str(r.get("deleted_at") or "")
            if deleted_at.startswith("2026-11-05") or deleted_at.startswith("2026-11-04"):
                cur.execute(
                    "UPDATE crm_labour SET deleted_at=NULL, updated_at=%s WHERE id=%s",
                    (now, rid),
                )
                undeleted += 1
                r["deleted_at"] = None

        # Restore core CRM fields from golden backup when ID matches
        g = golden.get(rid)
        if not g:
            # Strip etimeoffice source flag only
            if dj.get("source") == "etimeoffice" and not is_auto:
                for k in (
                    "source",
                    "etimeoffice_synced_at",
                    "machine_name",
                    "machine_mcid",
                    "machine_model",
                    "last_login_time",
                    "last_logout_time",
                    "last_punch_at",
                ):
                    dj.pop(k, None)
                # keep etimeoffice_empcode / code if present for future filtered sync
                cur.execute(
                    "UPDATE crm_labour SET data_json=%s, updated_at=%s WHERE id=%s",
                    (json.dumps(dj, ensure_ascii=False), now, rid),
                )
                restored_fields += 1
            continue

        name = (g.get("name") or r.get("name") or "").strip()
        phone = g.get("phone") if g.get("phone") not in (None, "") else r.get("phone")
        skill = g.get("skill_type") if g.get("skill_type") not in (None, "") else r.get("skill_type")
        # Prefer current non-zero rate, else backup
        cur_rate = float(r.get("daily_rate") or 0)
        bak_rate = float(g.get("daily_rate") or 0)
        daily_rate = cur_rate if cur_rate > 0 else bak_rate
        hourly = r.get("hourly_rate") if float(r.get("hourly_rate") or 0) > 0 else g.get("hourly_rate")
        opening = g.get("opening_balance") if g.get("opening_balance") is not None else r.get("opening_balance")

        # Preserve machine emp code if already set on a real employee; else backup code
        code = r.get("code")
        if not code:
            code = g.get("code")

        for k in (
            "source",
            "etimeoffice_synced_at",
            "machine_name",
            "machine_mcid",
            "machine_model",
            "last_login_time",
            "last_logout_time",
            "last_punch_at",
        ):
            dj.pop(k, None)
        if code:
            dj["etimeoffice_empcode"] = str(code)

        cur.execute(
            """
            UPDATE crm_labour
            SET name=%s, phone=%s, skill_type=%s, daily_rate=%s, hourly_rate=%s,
                opening_balance=%s, code=%s, notes=%s, data_json=%s,
                deleted_at=NULL, updated_at=%s
            WHERE id=%s
            """,
            (
                name,
                phone,
                skill,
                daily_rate,
                hourly,
                opening,
                code,
                g.get("notes") if g.get("notes") not in (None, "") else (r.get("notes") or ""),
                json.dumps(dj, ensure_ascii=False),
                now,
                rid,
            ),
        )
        restored_fields += 1

    conn.commit()
    cur.execute("SELECT COUNT(*) AS c FROM crm_labour WHERE deleted_at IS NULL")
    active = cur.fetchone()["c"]
    cur.execute(
        """
        SELECT id, name, code, daily_rate, skill_type, updated_at
        FROM crm_labour WHERE deleted_at IS NULL ORDER BY name
        """
    )
    print("soft_deleted_auto", soft_deleted_auto)
    print("undeleted", undeleted)
    print("restored_or_cleaned", restored_fields)
    print("active_now", active)
    for row in cur.fetchall():
        print(
            json.dumps(
                {
                    "name": row["name"],
                    "code": row["code"],
                    "daily_rate": float(row["daily_rate"] or 0),
                    "skill": row["skill_type"],
                },
                ensure_ascii=False,
            )
        )
    cur.close()
    conn.close()
    print("OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
