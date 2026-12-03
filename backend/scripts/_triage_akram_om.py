"""Find 9555/5006 under Akram on OM-related tables."""
from __future__ import annotations

import json
from sqlalchemy import text
from app.db.session import SessionLocal

db = SessionLocal()


def cols(table):
    return [c["Field"] for c in db.execute(text(f"SHOW COLUMNS FROM {table}")).mappings().all()]


def search(table, like_cols):
    existing = set(cols(table))
    use = [c for c in like_cols if c in existing]
    if not use:
        print(table, "no search cols among", like_cols, "have", existing[:30])
        return
    where = " OR ".join([f"{c} LIKE :p1 OR {c} LIKE :p2 OR LOWER({c}) LIKE :akram" for c in use])
    sql = f"SELECT * FROM {table} WHERE deleted_at IS NULL AND ({where}) ORDER BY updated_at DESC LIMIT 30"
    try:
        rows = db.execute(
            text(sql),
            {"p1": "%9555%", "p2": "%5006%", "akram": "%akram%"},
        ).mappings().all()
    except Exception as e:
        # some tables may lack updated_at
        sql2 = f"SELECT * FROM {table} WHERE ({where}) LIMIT 30"
        try:
            rows = db.execute(
                text(sql2),
                {"p1": "%9555%", "p2": "%5006%", "akram": "%akram%"},
            ).mappings().all()
        except Exception as e2:
            print(table, "ERR", e2)
            return
    print(f"\n=== {table} ({len(rows)}) cols={use} ===")
    for r in rows:
        d = dict(r)
        # shrink
        out = {}
        for k, v in d.items():
            if k in ("data_json", "items", "screenshot") or (isinstance(v, str) and len(v) > 200):
                continue
            if v is None or v == "":
                continue
            out[k] = v
        print(json.dumps(out, default=str, ensure_ascii=False))


try:
    for t in [
        "crm_estimates",
        "crm_job_sheets",
        "crm_jobsheets",
        "crm_sell_challans",
        "crm_work_orders",
        "crm_om_recent_jobs",
        "crm_invoices",
    ]:
        try:
            cols(t)
        except Exception:
            print("missing", t)
            continue
        search(
            t,
            [
                "vehicle_no",
                "vehicle_number",
                "vehicleNo",
                "party_name",
                "customer_name",
                "assignedManagerName",
                "assigned_manager_name",
                "assignee_name",
                "name",
            ],
        )
finally:
    db.close()
