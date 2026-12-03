#!/usr/bin/env python3
"""
Restore CRM manual labour attendance.

1) Undelete soft-deleted rows that still look manual (Quick marked).
2) Re-apply C:\\malwa-crm\\Data_base\\labour\\labour_attendance.json onto MySQL
   for matching ids / labour_id+date — strips etimeoffice overwrite damage.
"""
from __future__ import annotations

import json
import re
import uuid
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / "backend" / ".env"
BACKUP = Path(r"C:\malwa-crm\Data_base\labour\labour_attendance.json")


def db_conn():
    text = ENV.read_text(encoding="utf-8")
    raw = re.search(r"^DATABASE_URL=(.+)$", text, re.M).group(1).strip().strip('"').strip("'")
    raw = raw.replace("mysql+pymysql://", "mysql://")
    p = urlparse(raw)
    return pymysql.connect(
        host=p.hostname,
        port=p.port or 3306,
        user=unquote(p.username or ""),
        password=unquote(p.password or ""),
        database=(p.path or "/").lstrip("/").split("?")[0],
        charset="utf8mb4",
        autocommit=False,
        cursorclass=pymysql.cursors.DictCursor,
    )


def day_key(v) -> str:
    if v is None:
        return ""
    s = str(v).strip()
    return s[:10] if s else ""


def main() -> int:
    if not BACKUP.exists():
        raise SystemExit(f"backup missing: {BACKUP}")

    bak_rows = json.loads(BACKUP.read_text(encoding="utf-8"))
    if not isinstance(bak_rows, list):
        raise SystemExit("backup not a list")

    print("backup_rows", len(bak_rows))
    conn = db_conn()
    cur = conn.cursor()

    cur.execute("SELECT COUNT(*) AS c FROM crm_labour_attendance WHERE deleted_at IS NULL")
    print("active_before", cur.fetchone()["c"])

    # Map existing by id and by labour_id|date
    cur.execute(
        """
        SELECT id, labour_id, attendance_date, date, status, notes, deleted_at,
               hours_worked, overtime_hours, payment_amount, data_json
        FROM crm_labour_attendance
        """
    )
    existing = cur.fetchall()
    by_id = {r["id"]: r for r in existing}
    by_pair = {}
    for r in existing:
        lid = str(r.get("labour_id") or "")
        d = day_key(r.get("attendance_date") or r.get("date"))
        if lid and d:
            # prefer live over deleted for the pair key
            prev = by_pair.get(f"{lid}|{d}")
            if prev is None or (prev.get("deleted_at") and not r.get("deleted_at")):
                by_pair[f"{lid}|{d}"] = r

    restored_undelete = 0
    updated = 0
    inserted = 0
    skipped = 0
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    for b in bak_rows:
        bid = str(b.get("id") or "").strip()
        lid = str(b.get("labour_id") or "").strip()
        d = day_key(b.get("attendance_date") or b.get("date"))
        if not lid or not d:
            skipped += 1
            continue

        status = b.get("status") or "present"
        hours = b.get("hours_worked")
        ot = b.get("overtime_hours")
        pay = b.get("payment_amount")
        notes = b.get("notes")
        if notes and "eTimeOffice" in str(notes):
            notes = ""
        # clean data_json — backup has no source; keep manual payload
        dj = {
            "labour_id": lid,
            "attendance_date": d,
            "status": status,
            "hours_worked": hours,
            "overtime_hours": ot,
            "payment_amount": pay,
            "notes": notes or "",
        }
        dj_s = json.dumps(dj, ensure_ascii=False)

        row = by_id.get(bid) if bid else None
        if row is None:
            row = by_pair.get(f"{lid}|{d}")

        if row is None:
            new_id = bid or str(uuid.uuid4())
            cur.execute(
                """
                INSERT INTO crm_labour_attendance
                  (id, labour_id, attendance_date, date, status, hours_worked,
                   overtime_hours, payment_amount, notes, data_json,
                   created_at, updated_at, deleted_at)
                VALUES
                  (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NULL)
                """,
                (
                    new_id,
                    lid,
                    d,
                    d,
                    status,
                    hours,
                    ot,
                    pay,
                    notes,
                    dj_s,
                    b.get("created_at") or now,
                    now,
                ),
            )
            inserted += 1
            continue

        # Existing row — restore manual fields + undelete
        was_deleted = row.get("deleted_at") is not None
        cur.execute(
            """
            UPDATE crm_labour_attendance
            SET labour_id=%s,
                attendance_date=%s,
                date=%s,
                status=%s,
                hours_worked=%s,
                overtime_hours=%s,
                payment_amount=%s,
                notes=%s,
                data_json=%s,
                deleted_at=NULL,
                updated_at=%s
            WHERE id=%s
            """,
            (
                lid,
                d,
                d,
                status,
                hours,
                ot,
                pay,
                notes,
                dj_s,
                now,
                row["id"],
            ),
        )
        if was_deleted:
            restored_undelete += 1
        else:
            updated += 1

    conn.commit()

    cur.execute("SELECT COUNT(*) AS c FROM crm_labour_attendance WHERE deleted_at IS NULL")
    print("active_after", cur.fetchone()["c"])
    print(
        "undeleted",
        restored_undelete,
        "updated_live",
        updated,
        "inserted",
        inserted,
        "skipped",
        skipped,
    )

    cur.execute(
        """
        SELECT DATE_FORMAT(attendance_date, '%%Y-%%m') ym, COUNT(*) c
        FROM crm_labour_attendance
        WHERE deleted_at IS NULL
        GROUP BY ym
        ORDER BY ym
        """
    )
    # pymysql doesn't need %%
    cur.execute(
        """
        SELECT DATE_FORMAT(attendance_date, '%Y-%m') ym, COUNT(*) c
        FROM crm_labour_attendance
        WHERE deleted_at IS NULL
        GROUP BY ym
        ORDER BY ym
        """
    )
    print("months:")
    for r in cur.fetchall():
        print(r)

    cur.close()
    conn.close()
    print("OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
