"""Remove wrong Akram tags / duplicate OM rows for plates 9555 & 5006."""
from __future__ import annotations

from datetime import datetime
from sqlalchemy import text
from app.db.session import SessionLocal

NOW = datetime.utcnow()
db = SessionLocal()

# Confirmed wrong / duplicate rows from triage
SOFT_DELETE = [
    # Hindi-script duplicate estimate still "pending" under Akram
    ("crm_estimates", "40f22ae9-5517-4d2d-ab8c-62280a674d6d"),
    # Matching jobsheet still in-progress under Akram
    ("crm_jobsheets", "0b961193-4d20-42d5-a27c-9abf925defce"),
    # Duplicate labour bill tagged Akram (canonical bill afb18253 has no Akram)
    ("crm_sell_challans", "e0289afc-7f9b-48e6-9d71-bb21e9556b4e"),
    # Already status=deleted but may lack deleted_at
    ("crm_jobsheets", "4af144d8-1d6a-40b5-a27b-bb3919de63b8"),
]

BUG_IDS = [
    "53075150-520b-4e46-b822-38ea1b6fe97a",  # GST reload
    "7b1f9222-a958-4ceb-bc77-a8b63af8f11e",  # Akram 9555/5006
]

try:
    for table, rid in SOFT_DELETE:
        res = db.execute(
            text(
                f"""
                UPDATE {table}
                SET deleted_at = :now,
                    updated_at = :now,
                    status = CASE
                      WHEN status IS NULL OR status = '' THEN 'deleted'
                      WHEN LOWER(status) = 'deleted' THEN status
                      ELSE 'deleted'
                    END
                WHERE id = :id AND deleted_at IS NULL
                """
            ),
            {"now": NOW, "id": rid},
        )
        print("SOFT_DELETE", table, rid, "rows", res.rowcount)

    # Hide open work orders / recent jobs whose jobsheet is already completed
    wo = db.execute(
        text(
            """
            UPDATE crm_work_orders w
            JOIN crm_jobsheets j ON j.id = w.jobsheet_id
            SET w.om_visible = 0,
                w.updated_at = :now,
                w.status = 'completed'
            WHERE w.deleted_at IS NULL
              AND (w.om_visible IS NULL OR w.om_visible = 1)
              AND LOWER(COALESCE(j.status,'')) = 'completed'
            """
        ),
        {"now": NOW},
    )
    print("HIDE_WO_COMPLETED_SHEETS", wo.rowcount)

    rj = db.execute(
        text(
            """
            UPDATE crm_om_recent_jobs r
            JOIN crm_jobsheets j ON j.id = r.jobsheet_id
            SET r.deleted_at = :now,
                r.updated_at = :now,
                r.status = 'completed'
            WHERE r.deleted_at IS NULL
              AND LOWER(COALESCE(j.status,'')) = 'completed'
            """
        ),
        {"now": NOW},
    )
    print("SOFT_DELETE_RECENT_COMPLETED_SHEETS", rj.rowcount)

    # Clear any remaining Akram manager on 9555/5006 live rows (safety)
    for table in ("crm_estimates", "crm_jobsheets", "crm_sell_challans"):
        res = db.execute(
            text(
                f"""
                UPDATE {table}
                SET assignedManagerName = NULL,
                    assignedManagerId = NULL,
                    assignedManagerPhone = NULL,
                    updated_at = :now
                WHERE deleted_at IS NULL
                  AND LOWER(COALESCE(assignedManagerName,'')) LIKE '%akram%'
                  AND (
                    vehicle_no LIKE '%9555%'
                    OR vehicle_no LIKE '%5006%'
                    OR vehicle_no LIKE '%५००६%'
                    OR vehicle_no LIKE '%९५५५%'
                  )
                """
            ),
            {"now": NOW},
        )
        print("CLEAR_AKRAM_MANAGER", table, res.rowcount)

    for bid in BUG_IDS:
        db.execute(
            text(
                """
                UPDATE crm_bug_reports
                SET status = 'resolved', updated_at = :now
                WHERE id = :id
                """
            ),
            {"now": NOW, "id": bid},
        )
        print("BUG_RESOLVED", bid)

    db.commit()

    print("\n=== VERIFY remaining Akram+9555/5006 ===")
    for table in ("crm_estimates", "crm_jobsheets", "crm_sell_challans"):
        rows = db.execute(
            text(
                f"""
                SELECT id, vehicle_no, assignedManagerName, status, deleted_at
                FROM {table}
                WHERE (vehicle_no LIKE '%9555%' OR vehicle_no LIKE '%5006%' OR vehicle_no LIKE '%५००६%')
                  AND (
                    LOWER(COALESCE(assignedManagerName,'')) LIKE '%akram%'
                    OR deleted_at IS NULL
                  )
                ORDER BY updated_at DESC
                LIMIT 15
                """
            )
        ).mappings().all()
        print(table, [dict(r) for r in rows])

    print("DONE")
finally:
    db.close()
