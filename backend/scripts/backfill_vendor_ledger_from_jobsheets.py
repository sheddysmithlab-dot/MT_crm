"""Backfill crm_vendor_ledger_entries from jobsheet JSON (Vendor workOrder lines).

Jobsheets were synced with assigned Vendor + cost, but ledger credits were never
created (Electron/sync path). Web ledger then correctly showed only payments.
"""
from __future__ import annotations

import json
import uuid
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

DRY_RUN = False  # set True to preview only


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


def parse_items(raw):
    if not raw:
        return []
    if isinstance(raw, list):
        return [x for x in raw if isinstance(x, dict)]
    try:
        data = json.loads(raw) if isinstance(raw, str) else raw
    except Exception:
        return []
    if isinstance(data, list):
        return [x for x in data if isinstance(x, dict)]
    if isinstance(data, dict):
        out = []
        for key in ("inspection_items", "extra_work", "items"):
            val = data.get(key)
            if isinstance(val, list):
                out.extend([x for x in val if isinstance(x, dict)])
        return out
    return []


def vendor_pct(amount: float) -> float:
    total = float(amount or 0)
    if total < 1000:
        return 25
    if total <= 5999:
        return 25
    if total <= 10999:
        return 20
    if total <= 30999:
        return 15
    if total <= 50999:
        return 12
    if total <= 159999:
        return 10
    if total <= 500000:
        return 8
    return 8


def main():
    conn = load_db()
    c = conn.cursor()

    c.execute("SELECT id, name FROM crm_vendors WHERE deleted_at IS NULL")
    vendors_by_norm = {str(r["name"] or "").strip().upper(): r for r in c.fetchall()}

    c.execute(
        """
      SELECT vendor_id, entry_date,
             UPPER(TRIM(COALESCE(vehicle_no,''))) vno,
             COALESCE(reference_id,'') ref
      FROM crm_vendor_ledger_entries
      WHERE deleted_at IS NULL AND entry_type='job_sheet'
    """
    )
    existing_vehicle = set()
    existing_ref = set()
    for e in c.fetchall():
        existing_vehicle.add((e["vendor_id"], e["vno"]))
        if e["ref"]:
            existing_ref.add((e["vendor_id"], e["ref"]))

    c.execute(
        """
      SELECT id, date, vehicle_no, party_name, wheeler,
             items, inspection_items, extra_work, status
      FROM crm_jobsheets WHERE deleted_at IS NULL
    """
    )
    sheets = c.fetchall()

    inserts = []
    skipped = []

    for js in sheets:
        # Prefer nested items blob; also merge inspection/extra but dedupe
        blobs = []
        for field in ("items", "inspection_items", "extra_work"):
            blobs.extend(parse_items(js.get(field)))

        seen = set()
        unique = []
        for it in blobs:
            key = (
                str(it.get("item") or it.get("description") or ""),
                str(it.get("assignedTo") or it.get("assigned_to") or ""),
                str(it.get("cost") or it.get("rate") or ""),
                str(it.get("workOrder") or it.get("work_order") or ""),
            )
            if key in seen:
                continue
            seen.add(key)
            unique.append(it)

        groups = defaultdict(lambda: {"works": [], "total": 0.0, "vendor": None})
        for it in unique:
            wo = str(it.get("workOrder") or it.get("work_order") or "").strip()
            if wo.lower() != "vendor":
                continue
            assigned = str(it.get("assignedTo") or it.get("assigned_to") or "").strip()
            if not assigned:
                continue
            vend = vendors_by_norm.get(assigned.upper())
            if not vend:
                skipped.append(("no_vendor", assigned, js["id"]))
                continue
            try:
                cost = float(it.get("cost") or it.get("rate") or 0)
                mult = float(it.get("multiplier") or it.get("qty") or it.get("quantity") or 1) or 1
                amt = cost * mult
            except Exception:
                amt = 0.0
            if amt <= 0:
                continue
            g = groups[vend["id"]]
            g["vendor"] = vend
            g["works"].append(str(it.get("item") or it.get("description") or "Work"))
            g["total"] += amt

        vno = str(js.get("vehicle_no") or "").strip()
        for vid, g in groups.items():
            if (vid, js["id"]) in existing_ref:
                skipped.append(("has_ref", g["vendor"]["name"], js["id"]))
                continue
            if (vid, vno.upper()) in existing_vehicle and vno:
                skipped.append(("has_vehicle", g["vendor"]["name"], vno))
                continue

            pct = vendor_pct(g["total"])
            credit = round(g["total"] * pct / 100.0, 2)
            if credit <= 0:
                continue

            inserts.append(
                {
                    "id": str(uuid.uuid4()),
                    "vendor_id": vid,
                    "entry_date": js["date"],
                    "particulars": ", ".join(g["works"]),
                    "work": ", ".join(g["works"]),
                    "vehicle_no": vno or None,
                    "owner_name": (js.get("party_name") or None),
                    "wheeler": (js.get("wheeler") or None),
                    "debit": 0,
                    "credit": credit,
                    "debit_amount": 0,
                    "credit_amount": credit,
                    "reference_type": "job_sheet",
                    "reference_id": js["id"][:36],
                    "reference_no": vno or None,
                    "entry_type": "job_sheet",
                    "category": "Multiple Works",
                    "vendor_name": g["vendor"]["name"],
                    "base": g["total"],
                    "pct": pct,
                }
            )

    print(f"Will insert {len(inserts)} ledger credit rows (skipped {len(skipped)})")
    for row in inserts:
        print(
            f"  {row['entry_date']} | {row['vendor_name'].strip()} | {row['vehicle_no']} | "
            f"base={row['base']} pct={row['pct']}% credit={row['credit']} | {row['work'][:50]}"
        )

    if DRY_RUN:
        print("DRY_RUN — no writes")
        conn.close()
        return

    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    for row in inserts:
        c.execute(
            """
          INSERT INTO crm_vendor_ledger_entries (
            id, vendor_id, entry_date, particulars, work,
            vehicle_no, owner_name, wheeler,
            debit, credit, debit_amount, credit_amount,
            reference_type, reference_id, reference_no, entry_type, category,
            created_at, updated_at
          ) VALUES (
            %(id)s, %(vendor_id)s, %(entry_date)s, %(particulars)s, %(work)s,
            %(vehicle_no)s, %(owner_name)s, %(wheeler)s,
            %(debit)s, %(credit)s, %(debit_amount)s, %(credit_amount)s,
            %(reference_type)s, %(reference_id)s, %(reference_no)s, %(entry_type)s, %(category)s,
            %(created_at)s, %(updated_at)s
          )
        """,
            {**row, "created_at": now, "updated_at": now},
        )

    conn.commit()
    print(f"Inserted {len(inserts)} rows OK")

    # Verify SHANU July
    c.execute(
        """
      SELECT entry_type, COUNT(*) n,
             ROUND(SUM(debit_amount),2) deb, ROUND(SUM(credit_amount),2) cred
      FROM crm_vendor_ledger_entries
      WHERE deleted_at IS NULL
        AND vendor_id='d6ffb705-755a-4fbb-8ef7-104ff37b565d'
        AND entry_date >= '2026-07-01' AND entry_date < '2026-08-01'
      GROUP BY entry_type
    """
    )
    print("SHANU July after:", c.fetchall())
    conn.close()


if __name__ == "__main__":
    main()
