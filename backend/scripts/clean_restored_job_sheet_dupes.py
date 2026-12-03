"""Clean duplicate restored job_sheet rows (keep Electron import + unique Jul/Aug)."""
from __future__ import annotations

import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

sys.stdout.reconfigure(encoding="utf-8")


def load_db():
    env = Path(__file__).resolve().parents[1] / ".env"
    url = next(
        line.split("=", 1)[1].strip()
        for line in env.read_text(encoding="utf-8").splitlines()
        if line.startswith("DATABASE_URL=")
    )
    raw = url.replace("mysql+pymysql://", "mysql://")
    p = urlparse(raw)
    return pymysql.connect(
        host=p.hostname,
        port=p.port or 3306,
        user=unquote(p.username or ""),
        password=unquote(p.password or ""),
        database=p.path.lstrip("/").split("?")[0],
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
        autocommit=False,
    )


def main():
    conn = load_db()
    c = conn.cursor()
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    # 1) Soft-delete restored non-electron rows on/before 2026-06-10 (covered by Electron import)
    c.execute(
        """
        UPDATE crm_vendor_ledger_entries
        SET deleted_at=%s, updated_at=%s
        WHERE deleted_at IS NULL AND entry_type='job_sheet'
          AND (synced_from IS NULL OR synced_from <> 'electron_full_sync')
          AND entry_date <= '2026-06-10'
        """,
        (now, now),
    )
    print("drop pre-Jun11 restored vendor", c.rowcount)

    # 2) Soft-delete orphan vendor_id not in crm_vendors
    c.execute(
        """
        UPDATE crm_vendor_ledger_entries e
        LEFT JOIN crm_vendors v ON v.id=e.vendor_id AND v.deleted_at IS NULL
        SET e.deleted_at=%s, e.updated_at=%s
        WHERE e.deleted_at IS NULL AND e.entry_type='job_sheet' AND v.id IS NULL
        """,
        (now, now),
    )
    print("drop orphan vendor_id rows", c.rowcount)

    # 3) Dedupe Jun 11–Jun 30 restored rows: keep earliest id per vendor/date/vehicle/credit
    c.execute(
        """
        SELECT id, vendor_id, entry_date, vehicle_no, credit_amount, created_at
        FROM crm_vendor_ledger_entries
        WHERE deleted_at IS NULL AND entry_type='job_sheet'
          AND (synced_from IS NULL OR synced_from <> 'electron_full_sync')
          AND entry_date >= '2026-06-11' AND entry_date < '2026-07-01'
        ORDER BY created_at ASC, id ASC
        """
    )
    seen = set()
    drop_ids = []
    for r in c.fetchall():
        key = (
            r["vendor_id"],
            str(r["entry_date"]),
            str(r["vehicle_no"] or "").strip().upper(),
            float(r["credit_amount"] or 0),
        )
        if key in seen:
            drop_ids.append(r["id"])
        else:
            seen.add(key)
    for i in drop_ids:
        c.execute(
            "UPDATE crm_vendor_ledger_entries SET deleted_at=%s, updated_at=%s WHERE id=%s",
            (now, now, i),
        )
    print("dedupe Jun11-30 vendor", len(drop_ids), "kept", len(seen))

    # Same for labour restored pre-cutoff
    c.execute(
        """
        UPDATE crm_labour_ledger_entries
        SET deleted_at=%s, updated_at=%s
        WHERE deleted_at IS NULL AND entry_type='job_sheet'
          AND (synced_from IS NULL OR synced_from <> 'electron_full_sync')
          AND entry_date <= '2026-06-10'
        """,
        (now, now),
    )
    print("drop pre-Jun11 restored labour", c.rowcount)

    conn.commit()

    c.execute(
        """
        SELECT COUNT(*) n, ROUND(SUM(COALESCE(credit_amount,credit,0)),2) cred,
               MIN(entry_date) mn, MAX(entry_date) mx
        FROM crm_vendor_ledger_entries
        WHERE deleted_at IS NULL AND entry_type='job_sheet'
        """
    )
    print("vendor final", c.fetchone())
    c.execute(
        """
        SELECT COUNT(*) n, ROUND(SUM(COALESCE(credit_amount,credit,0)),2) cred,
               MIN(entry_date) mn, MAX(entry_date) mx
        FROM crm_labour_ledger_entries
        WHERE deleted_at IS NULL AND entry_type='job_sheet'
        """
    )
    print("labour final", c.fetchone())
    c.execute(
        """
        SELECT v.name, COUNT(*) n, ROUND(SUM(COALESCE(e.credit_amount,e.credit,0)),2) cred
        FROM crm_vendor_ledger_entries e
        JOIN crm_vendors v ON v.id=e.vendor_id
        WHERE e.deleted_at IS NULL AND e.entry_type='job_sheet'
        GROUP BY v.name ORDER BY cred DESC
        """
    )
    for r in c.fetchall():
        print(" ", r)
    conn.close()


if __name__ == "__main__":
    main()
