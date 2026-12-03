"""Restore soft-deleted MySQL job_sheet ledger rows from after Electron cutoff (Jun 2026)."""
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

    # Show candidates
    c.execute(
        """
        SELECT id, vendor_id, entry_date, vehicle_no, credit_amount, synced_from, deleted_at
        FROM crm_vendor_ledger_entries
        WHERE entry_type='job_sheet' AND deleted_at IS NOT NULL
        ORDER BY entry_date
        """
    )
    rows = c.fetchall()
    print(f"soft-deleted vendor job_sheet: {len(rows)}")
    for r in rows:
        print(
            " ",
            r["entry_date"],
            r["vehicle_no"],
            r["credit_amount"],
            r["synced_from"],
            str(r["id"])[:36],
        )

    # Restore rows that are NOT the bad collision sync (id==vendor_id) and preferably post-June
    # Also restore any pre-June that aren't covered — safer: restore all soft-deleted except
    # synced_from='electron_full_sync' (those were bad 7 or intentional replaces)
    c.execute(
        """
        UPDATE crm_vendor_ledger_entries
        SET deleted_at=NULL, updated_at=%s
        WHERE entry_type='job_sheet'
          AND deleted_at IS NOT NULL
          AND (synced_from IS NULL OR synced_from <> 'electron_full_sync')
        """,
        (now,),
    )
    print("restored vendor", c.rowcount)

    c.execute(
        """
        SELECT id, labour_id, entry_date, vehicle_no, credit_amount, synced_from
        FROM crm_labour_ledger_entries
        WHERE entry_type='job_sheet' AND deleted_at IS NOT NULL
        ORDER BY entry_date
        """
    )
    lrows = c.fetchall()
    print(f"soft-deleted labour job_sheet: {len(lrows)}")
    for r in lrows:
        print(" ", r["entry_date"], r["vehicle_no"], r["credit_amount"], r["synced_from"])

    c.execute(
        """
        UPDATE crm_labour_ledger_entries
        SET deleted_at=NULL, updated_at=%s
        WHERE entry_type='job_sheet'
          AND deleted_at IS NOT NULL
          AND (synced_from IS NULL OR synced_from <> 'electron_full_sync')
        """,
        (now,),
    )
    print("restored labour", c.rowcount)

    conn.commit()

    c.execute(
        """
        SELECT COUNT(*) n, ROUND(SUM(COALESCE(credit_amount,credit,0)),2) cred,
               MIN(entry_date) mn, MAX(entry_date) mx
        FROM crm_vendor_ledger_entries
        WHERE deleted_at IS NULL AND entry_type='job_sheet'
        """
    )
    print("vendor after", c.fetchone())
    c.execute(
        """
        SELECT COUNT(*) n, ROUND(SUM(COALESCE(credit_amount,credit,0)),2) cred,
               MIN(entry_date) mn, MAX(entry_date) mx
        FROM crm_labour_ledger_entries
        WHERE deleted_at IS NULL AND entry_type='job_sheet'
        """
    )
    print("labour after", c.fetchone())

    c.execute(
        """
        SELECT v.name, COUNT(*) n, ROUND(SUM(COALESCE(e.credit_amount,e.credit,0)),2) cred
        FROM crm_vendor_ledger_entries e
        JOIN crm_vendors v ON v.id=e.vendor_id
        WHERE e.deleted_at IS NULL AND e.entry_type='job_sheet'
        GROUP BY v.name ORDER BY cred DESC
        """
    )
    print("Vendor totals:")
    for r in c.fetchall():
        print(" ", r)
    conn.close()


if __name__ == "__main__":
    main()
