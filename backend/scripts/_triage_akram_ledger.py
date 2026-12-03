"""Check if 9555/5006 appear on Akram labour/vendor ledgers or wrong manager fields in Indexed sense."""
from __future__ import annotations

import json
from sqlalchemy import text
from app.db.session import SessionLocal

db = SessionLocal()


def dump(sql, **p):
    rows = db.execute(text(sql), p).mappings().all()
    print("ROWS", len(rows))
    for r in rows:
        d = {k: v for k, v in dict(r).items() if v not in (None, "", []) and k != "data_json"}
        print(json.dumps(d, default=str, ensure_ascii=False)[:500])


try:
    print("=== LABOUR AKRAM ===")
    dump(
        """
        SELECT id, name, status, deleted_at FROM crm_labour
        WHERE LOWER(name) LIKE '%akram%'
        """
    )

    print("\n=== LABOUR LEDGER hits 9555/5006 or akram ===")
    cols = [c["Field"] for c in db.execute(text("SHOW COLUMNS FROM crm_labour_ledger_entries")).mappings()]
    print("cols", cols)
    labour_id_clause = ""
    # find entries mentioning plates in particulars/notes/vehicle
    like_cols = [c for c in ("particulars", "notes", "description", "vehicle_no", "reference", "narration") if c in cols]
    if like_cols:
        wh = " OR ".join([f"{c} LIKE :a OR {c} LIKE :b" for c in like_cols])
        dump(
            f"""
            SELECT * FROM crm_labour_ledger_entries
            WHERE deleted_at IS NULL AND ({wh})
            ORDER BY entry_date DESC LIMIT 40
            """,
            a="%9555%",
            b="%5006%",
        )

    print("\n=== Linked to AKRAM ANSARI labour id ===")
    dump(
        """
        SELECT id, labour_id, entry_date, debit, credit, particulars, reference_type, reference_id, deleted_at
        FROM crm_labour_ledger_entries
        WHERE deleted_at IS NULL
          AND labour_id IN (
            SELECT id FROM crm_labour WHERE LOWER(name) LIKE '%akram%'
          )
        ORDER BY entry_date DESC
        LIMIT 40
        """
    )

    print("\n=== Estimates/JS/Challan with Akram manager AND plate 9555/5006 ===")
    for table in ("crm_estimates", "crm_jobsheets", "crm_sell_challans"):
        dump(
            f"""
            SELECT id, vehicle_no, party_name, assignedManagerName, status, deleted_at
            FROM {table}
            WHERE deleted_at IS NULL
              AND LOWER(COALESCE(assignedManagerName,'')) LIKE '%akram%'
              AND (vehicle_no LIKE '%9555%' OR vehicle_no LIKE '%5006%')
            """
        )

    print("\n=== Any row with plate + Akram in data_json ===")
    for table in ("crm_estimates", "crm_jobsheets", "crm_sell_challans", "crm_om_recent_jobs", "crm_work_orders"):
        try:
            dump(
                f"""
                SELECT id, vehicle_no, assignedManagerName, status
                FROM {table}
                WHERE (vehicle_no LIKE '%9555%' OR vehicle_no LIKE '%5006%')
                  AND (
                    LOWER(COALESCE(assignedManagerName,'')) LIKE '%akram%'
                    OR LOWER(CAST(data_json AS CHAR)) LIKE '%akram%'
                  )
                LIMIT 20
                """
            )
        except Exception as e:
            print(table, e)
finally:
    db.close()
