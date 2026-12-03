"""Find Gemini-created jobsheet for Dipak / 9770980331 / HH 2879."""
import json
from sqlalchemy import text
from app.db.session import SessionLocal

db = SessionLocal()
try:
    rows = db.execute(
        text(
            """
            SELECT id, job_no, status, date, vehicle_no, party_name, phone, contact_no,
                   assignedManagerName,
                   JSON_TYPE(items) AS items_type,
                   JSON_LENGTH(items) AS items_len,
                   JSON_TYPE(inspection_items) AS insp_type,
                   JSON_LENGTH(inspection_items) AS insp_len,
                   JSON_TYPE(extra_work) AS extra_type,
                   JSON_LENGTH(extra_work) AS extra_len,
                   total, grand_total, subtotal_inspection, subtotal_extra, discount,
                   LEFT(CAST(items AS CHAR), 400) AS items_head,
                   LEFT(CAST(inspection_items AS CHAR), 200) AS insp_head,
                   LEFT(CAST(data_json AS CHAR), 300) AS data_head,
                   created_at, updated_at, synced_from
            FROM crm_jobsheets
            WHERE deleted_at IS NULL
              AND (
                vehicle_no LIKE '%2879%'
                OR party_name LIKE '%epak%'
                OR party_name LIKE '%triw%'
                OR party_name LIKE '%triv%'
                OR phone LIKE '%9770980331%'
                OR contact_no LIKE '%9770980331%'
              )
            ORDER BY updated_at DESC
            LIMIT 5
            """
        )
    ).mappings().all()
    print("matches", len(rows))
    for r in rows:
        d = dict(r)
        for k, v in list(d.items()):
            if hasattr(v, "isoformat"):
                d[k] = v.isoformat()
        print(json.dumps(d, ensure_ascii=False, default=str))
        print("---")

    # Also check if written to jobs / estimates by mistake
    for table in ("crm_jobs", "crm_estimates", "crm_inspections"):
        n = db.execute(
            text(
                f"SELECT COUNT(*) FROM {table} WHERE deleted_at IS NULL AND "
                f"(vehicle_no LIKE '%2879%' OR party_name LIKE '%epak%' OR party_name LIKE '%triw%')"
            )
        ).scalar()
        print(table, "count", n)
finally:
    db.close()
