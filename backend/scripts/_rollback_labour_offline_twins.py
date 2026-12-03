"""Rollback labour soft-delete restores that created same-day payment twins.

Those offline ids were replaced on live by newer UUID rows; restoring them
doubled daily_earning debits. Soft-delete the restored ids again and recalc.
Keep YUNUNS job_sheet insert.
"""
from __future__ import annotations

import sys
from datetime import datetime

from sqlalchemy import text

from app.db.session import SessionLocal

APPLY = "apply" in sys.argv
NOW = datetime.utcnow()

# restored offline ids that now twin with live replacements
ROLLBACK_IDS = [
    "0d7afaa2-0138-47ec-9a8a-11cc69d9e0e5",  # RAFIQ
    "56185e09-9c6f-4706-a79a-1b14a611cb19",  # SAHIL
    "5e3a6624-a0cf-48ac-83d3-c9ccaa85333b",  # TOHID
    "64c02f09-14a0-4dcf-9f33-619f12c12e20",  # TOHID
    "ae5a5e78-4b55-4d49-82b5-dc48d1a972d6",  # TOHID
    "b5db1a8f-0d10-4dc4-a252-de200fc0cad8",  # RAFIQ
    "bd0b52c3-2021-44c1-88ec-ceb3fc3d7382",  # BASHARAT
    "c9f7569c-564c-43e8-b241-693b022813b0",  # RAFIQ
    "da99160b-0db6-48d2-8456-df9e4d54bbdd",  # rizwan
    "f31ad8c9-6af8-499e-9292-d7252607df54",  # RAFIQ
]

# SABIR restore used vendor master id as ledger id — also created work twin noise
VENDOR_ROLLBACK_IDS = [
    "5e09f84a-3c90-4adf-a95f-7ae631279029",
]

db = SessionLocal()
try:
    labour_touch = set()
    for rid in ROLLBACK_IDS:
        row = db.execute(
            text(
                """
                SELECT id, labour_id, deleted_at,
                       LEFT(CAST(entry_date AS CHAR),10) d,
                       COALESCE(debit_amount, debit, 0) dr,
                       COALESCE(credit_amount, credit, 0) cr
                FROM crm_labour_ledger_entries WHERE id=:id
                """
            ),
            {"id": rid},
        ).mappings().first()
        print("LABOUR", dict(row) if row else rid)
        if not row or row["deleted_at"] is not None:
            continue
        labour_touch.add(row["labour_id"])
        if APPLY:
            db.execute(
                text(
                    """
                    UPDATE crm_labour_ledger_entries
                    SET deleted_at=:now, updated_at=:now, status='deleted'
                    WHERE id=:id AND deleted_at IS NULL
                    """
                ),
                {"now": NOW, "id": rid},
            )

    vendor_touch = set()
    for rid in VENDOR_ROLLBACK_IDS:
        row = db.execute(
            text(
                """
                SELECT id, vendor_id, deleted_at,
                       LEFT(CAST(entry_date AS CHAR),10) d,
                       COALESCE(debit_amount, debit, 0) dr,
                       COALESCE(credit_amount, credit, 0) cr
                FROM crm_vendor_ledger_entries WHERE id=:id
                """
            ),
            {"id": rid},
        ).mappings().first()
        print("VENDOR", dict(row) if row else rid)
        if not row or row["deleted_at"] is not None:
            continue
        vendor_touch.add(row["vendor_id"])
        if APPLY:
            db.execute(
                text(
                    """
                    UPDATE crm_vendor_ledger_entries
                    SET deleted_at=:now, updated_at=:now, status='deleted'
                    WHERE id=:id AND deleted_at IS NULL
                    """
                ),
                {"now": NOW, "id": rid},
            )

    if APPLY:
        for lid in labour_touch:
            opening = db.execute(
                text("SELECT opening_balance FROM crm_labour WHERE id=:id"), {"id": lid}
            ).scalar()
            tot = db.execute(
                text(
                    """
                    SELECT COALESCE(SUM(COALESCE(credit_amount, credit, 0)),0) c,
                           COALESCE(SUM(COALESCE(debit_amount, debit, 0)),0) d
                    FROM crm_labour_ledger_entries
                    WHERE labour_id=:id AND deleted_at IS NULL
                    """
                ),
                {"id": lid},
            ).mappings().first()
            bal = float(opening or 0) + float(tot["c"]) - float(tot["d"])
            db.execute(
                text("UPDATE crm_labour SET current_balance=:b, updated_at=:now WHERE id=:id"),
                {"b": bal, "now": NOW, "id": lid},
            )
            print("LABOUR_BAL", lid, bal)
        for vid in vendor_touch:
            opening = db.execute(
                text("SELECT opening_balance FROM crm_vendors WHERE id=:id"), {"id": vid}
            ).scalar()
            if opening is None:
                print("VENDOR_BAL_SKIP", vid)
                continue
            tot = db.execute(
                text(
                    """
                    SELECT COALESCE(SUM(COALESCE(credit_amount, credit, 0)),0) c,
                           COALESCE(SUM(COALESCE(debit_amount, debit, 0)),0) d
                    FROM crm_vendor_ledger_entries
                    WHERE vendor_id=:id AND deleted_at IS NULL
                      AND LOWER(COALESCE(particulars,'')) <> 'opening balance'
                      AND LOWER(COALESCE(reference_type,'')) <> 'opening'
                    """
                ),
                {"id": vid},
            ).mappings().first()
            bal = float(opening or 0) + float(tot["c"]) - float(tot["d"])
            db.execute(
                text("UPDATE crm_vendors SET current_balance=:b, updated_at=:now WHERE id=:id"),
                {"b": bal, "now": NOW, "id": vid},
            )
            print("VENDOR_BAL", vid, bal)
        db.commit()
        print("APPLIED")
    else:
        db.rollback()
        print("DRY_RUN")
finally:
    db.close()
