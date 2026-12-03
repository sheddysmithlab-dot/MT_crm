"""One-time FULL sync: Electron local job_sheet ledgers → Hostinger MySQL.

Source of truth for historical work credits is Electron Dexie/file DB:
  C:\\malwa-crm\\Data_base\\vendors\\vendor_ledger_entries.json
  C:\\malwa-crm\\Data_base\\labour\\labour_ledger_entries.json

MySQL currently has only a few job_sheet rows (web never got Electron credits).
This script:
  1) soft-deletes existing MySQL entry_type=job_sheet (vendor + labour)
  2) inserts ALL Electron job_sheet ledger rows (remap ids by name if needed)
  3) optionally fills empty jobsheet items from Electron jobsheets.json
Does NOT touch payment/voucher rows.
"""
from __future__ import annotations

import json
import sys
import uuid
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

sys.stdout.reconfigure(encoding="utf-8")

DRY_RUN = False
ELECTRON_ROOT = Path(r"C:\malwa-crm\Data_base")
SYNC_JOBSHEET_ITEMS = True  # fill empty MySQL jobsheet JSON from Electron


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


def load_json_list(path: Path):
    raw = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(raw, list):
        return raw
    if isinstance(raw, dict):
        for k in ("data", "records", "items", "rows"):
            if isinstance(raw.get(k), list):
                return raw[k]
        vals = list(raw.values())
        if vals and all(isinstance(v, dict) for v in vals):
            return vals
    return []


def norm_name(s: str) -> str:
    return " ".join(str(s or "").strip().upper().split())


def as_date(v):
    if v is None:
        return None
    s = str(v).strip()
    if not s:
        return None
    return s[:10]


def money(v):
    try:
        return float(v or 0)
    except Exception:
        return 0.0


def is_job_sheet(entry: dict) -> bool:
    et = str(entry.get("entry_type") or "").strip().lower()
    rt = str(entry.get("reference_type") or "").strip().lower()
    return et == "job_sheet" or rt == "job_sheet"


def sheet_has_items(js: dict) -> bool:
    for f in ("items", "inspection_items", "extra_work"):
        val = js.get(f)
        if isinstance(val, list) and val:
            return True
        if isinstance(val, dict) and any(
            isinstance(val.get(k), list) and val.get(k) for k in ("inspection_items", "extra_work", "items")
        ):
            return True
        if isinstance(val, str) and val.strip() not in ("", "null", "[]", "{}"):
            return True
    return False


def main():
    conn = load_db()
    c = conn.cursor()
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    # Masters
    c.execute("SELECT id, name FROM crm_vendors WHERE deleted_at IS NULL")
    vendors = c.fetchall()
    vendors_by_id = {r["id"]: r for r in vendors}
    vendors_by_name = {norm_name(r["name"]): r for r in vendors}

    c.execute("SELECT id, name FROM crm_labour WHERE deleted_at IS NULL")
    labourers = c.fetchall()
    labour_by_id = {r["id"]: r for r in labourers}
    labour_by_name = {norm_name(r["name"]): r for r in labourers}

    # Electron ledgers
    v_entries = [e for e in load_json_list(ELECTRON_ROOT / "vendors" / "vendor_ledger_entries.json") if is_job_sheet(e)]
    l_entries = [e for e in load_json_list(ELECTRON_ROOT / "labour" / "labour_ledger_entries.json") if is_job_sheet(e)]
    print(f"Electron job_sheet vendor={len(v_entries)} labour={len(l_entries)}")

    # Electron vendor/labour name maps for remap
    e_vendors = load_json_list(ELECTRON_ROOT / "vendors" / "vendors.json")
    e_labour = load_json_list(ELECTRON_ROOT / "labour" / "labour.json")
    e_vendor_name = {r.get("id"): norm_name(r.get("name")) for r in e_vendors if isinstance(r, dict)}
    e_labour_name = {r.get("id"): norm_name(r.get("name")) for r in e_labour if isinstance(r, dict)}

    # Known orphan Electron master ids → current MySQL masters
    ORPHAN_VENDOR = {
        "8a485c2b-c3a8-45dd-922d-37ebbadc13ce": "3b1d1fb0-b23b-4098-a0a8-2b79f637fc04",  # old MUSAHID
    }
    ORPHAN_LABOUR = {}

    def resolve_vendor_id(entry):
        vid = entry.get("vendor_id") or entry.get("vendorId")
        if vid and vid in ORPHAN_VENDOR:
            vid = ORPHAN_VENDOR[vid]
        if vid and vid in vendors_by_id:
            return vid
        name = norm_name(entry.get("vendor_name") or entry.get("name") or "")
        if not name and vid:
            name = e_vendor_name.get(vid, "")
        if name and name in vendors_by_name:
            return vendors_by_name[name]["id"]
        # fuzzy: startswith / contains
        for n, r in vendors_by_name.items():
            if name and (name in n or n in name):
                return r["id"]
        return None

    def resolve_labour_id(entry):
        lid = entry.get("labour_id") or entry.get("labourId")
        if lid and lid in ORPHAN_LABOUR:
            lid = ORPHAN_LABOUR[lid]
        if lid and lid in labour_by_id:
            return lid
        name = norm_name(entry.get("labour_name") or entry.get("name") or "")
        if not name and lid:
            name = e_labour_name.get(lid, "")
        if name and name in labour_by_name:
            return labour_by_name[name]["id"]
        for n, r in labour_by_name.items():
            if name and (name in n or n in name):
                return r["id"]
        return None

    vendor_rows = []
    vendor_skip = []
    for e in v_entries:
        vid = resolve_vendor_id(e)
        if not vid:
            vendor_skip.append(e.get("vendor_id") or e.get("vendor_name") or "?")
            continue
        credit = money(e.get("credit_amount") if e.get("credit_amount") is not None else e.get("credit"))
        debit = money(e.get("debit_amount") if e.get("debit_amount") is not None else e.get("debit"))
        # Always new UUID — Electron legacy ids are long composites / sometimes = vendor_id
        raw_id = str(e.get("id") or "").strip()
        eid = str(uuid.uuid4())
        notes = e.get("notes") or None
        if raw_id:
            tag = f"electron_id={raw_id}"
            notes = f"{notes} | {tag}" if notes else tag
        vendor_rows.append(
            {
                "id": eid,
                "vendor_id": vid,
                "entry_date": as_date(e.get("entry_date") or e.get("date")),
                "particulars": e.get("particulars") or e.get("work") or "Work",
                "work": e.get("work") or e.get("particulars") or "Work",
                "vehicle_no": e.get("vehicle_no") or e.get("vehicleNo") or None,
                "owner_name": e.get("owner_name") or e.get("party_name") or None,
                "wheeler": e.get("wheeler") or None,
                "debit": debit,
                "credit": credit,
                "debit_amount": debit,
                "credit_amount": credit,
                "reference_type": "job_sheet",
                "reference_id": (str(e.get("reference_id"))[:36] if e.get("reference_id") else None),
                "reference_no": e.get("reference_no") or e.get("vehicle_no") or None,
                "entry_type": "job_sheet",
                "category": e.get("category") or "Multiple Works",
                "payment_mode": e.get("payment_mode") or None,
                "notes": notes,
                "synced_from": "electron_full_sync",
            }
        )

    labour_rows = []
    labour_skip = []
    for e in l_entries:
        lid = resolve_labour_id(e)
        if not lid:
            labour_skip.append(e.get("labour_id") or e.get("labour_name") or "?")
            continue
        credit = money(e.get("credit_amount") if e.get("credit_amount") is not None else e.get("credit"))
        debit = money(e.get("debit_amount") if e.get("debit_amount") is not None else e.get("debit"))
        raw_id = str(e.get("id") or "").strip()
        eid = str(uuid.uuid4())
        notes = e.get("notes") or None
        if raw_id:
            tag = f"electron_id={raw_id}"
            notes = f"{notes} | {tag}" if notes else tag
        labour_rows.append(
            {
                "id": eid,
                "labour_id": lid,
                "entry_date": as_date(e.get("entry_date") or e.get("date")),
                "particulars": e.get("particulars") or e.get("work") or "Work",
                "work": e.get("work") or e.get("particulars") or "Work",
                "vehicle_no": e.get("vehicle_no") or e.get("vehicleNo") or None,
                "owner_name": e.get("owner_name") or e.get("party_name") or None,
                "debit": debit,
                "credit": credit,
                "debit_amount": debit,
                "credit_amount": credit,
                "reference_type": "job_sheet",
                "reference_id": (str(e.get("reference_id"))[:36] if e.get("reference_id") else None),
                "reference_no": e.get("reference_no") or e.get("vehicle_no") or None,
                "entry_type": "job_sheet",
                "category": e.get("category") or "Multiple Works",
                "notes": notes,
                "synced_from": "electron_full_sync",
            }
        )

    print(f"Ready vendor inserts={len(vendor_rows)} skip={len(vendor_skip)}")
    print(f"Ready labour inserts={len(labour_rows)} skip={len(labour_skip)}")
    from collections import Counter

    if vendor_skip:
        print(" vendor skip sample", Counter(vendor_skip).most_common(10))
    if labour_skip:
        print(" labour skip sample", Counter(labour_skip).most_common(10))

    c.execute(
        "SELECT COUNT(*) n FROM crm_vendor_ledger_entries WHERE deleted_at IS NULL AND entry_type='job_sheet'"
    )
    print("MySQL vendor job_sheet before", c.fetchone()["n"])
    c.execute(
        "SELECT COUNT(*) n FROM crm_labour_ledger_entries WHERE deleted_at IS NULL AND entry_type='job_sheet'"
    )
    print("MySQL labour job_sheet before", c.fetchone()["n"])

    if DRY_RUN:
        print("DRY_RUN — no writes")
        conn.close()
        return

    # Soft-delete existing job_sheet rows only
    c.execute(
        """
        UPDATE crm_vendor_ledger_entries
        SET deleted_at=%s, updated_at=%s
        WHERE deleted_at IS NULL AND entry_type='job_sheet'
        """,
        (now, now),
    )
    v_del = c.rowcount
    c.execute(
        """
        UPDATE crm_labour_ledger_entries
        SET deleted_at=%s, updated_at=%s
        WHERE deleted_at IS NULL AND entry_type='job_sheet'
        """,
        (now, now),
    )
    l_del = c.rowcount
    print(f"Soft-deleted vendor={v_del} labour={l_del} old job_sheet rows")

    # Insert all rows with fresh UUIDs
    for row in vendor_rows:
        c.execute(
            """
            INSERT INTO crm_vendor_ledger_entries (
              id, vendor_id, entry_date, particulars, work, vehicle_no, owner_name, wheeler,
              debit, credit, debit_amount, credit_amount,
              reference_type, reference_id, reference_no, entry_type, category,
              payment_mode, notes, synced_from, created_at, updated_at
            ) VALUES (
              %(id)s, %(vendor_id)s, %(entry_date)s, %(particulars)s, %(work)s, %(vehicle_no)s, %(owner_name)s, %(wheeler)s,
              %(debit)s, %(credit)s, %(debit_amount)s, %(credit_amount)s,
              %(reference_type)s, %(reference_id)s, %(reference_no)s, %(entry_type)s, %(category)s,
              %(payment_mode)s, %(notes)s, %(synced_from)s, %(created_at)s, %(updated_at)s
            )
            """,
            {**row, "created_at": now, "updated_at": now},
        )

    for row in labour_rows:
        cols = [
            "id",
            "labour_id",
            "entry_date",
            "particulars",
            "work",
            "vehicle_no",
            "owner_name",
            "debit",
            "credit",
            "debit_amount",
            "credit_amount",
            "reference_type",
            "reference_id",
            "reference_no",
            "entry_type",
            "category",
            "notes",
            "synced_from",
            "created_at",
            "updated_at",
        ]
        payload = {**row, "created_at": now, "updated_at": now}
        c.execute(
            f"""
            INSERT INTO crm_labour_ledger_entries ({', '.join(cols)})
            VALUES ({', '.join('%('+k+')s' for k in cols)})
            """,
            payload,
        )

    # Optional: fill empty jobsheet JSON from Electron
    sheets_updated = 0
    if SYNC_JOBSHEET_ITEMS:
        e_sheets = load_json_list(ELECTRON_ROOT / "jobs" / "jobsheets.json")
        e_by_id = {s.get("id"): s for s in e_sheets if s.get("id")}
        c.execute(
            "SELECT id, items, inspection_items, extra_work FROM crm_jobsheets WHERE deleted_at IS NULL"
        )
        for js in c.fetchall():
            if sheet_has_items(
                {
                    "items": js["items"],
                    "inspection_items": js["inspection_items"],
                    "extra_work": js["extra_work"],
                }
            ):
                continue
            src = e_by_id.get(js["id"])
            if not src or not sheet_has_items(src):
                continue
            insp = src.get("inspection_items")
            extra = src.get("extra_work")
            items = src.get("items")
            if not isinstance(items, (list, dict, str)):
                items = {
                    "inspection_items": insp if isinstance(insp, list) else [],
                    "extra_work": extra if isinstance(extra, list) else [],
                }
            c.execute(
                """
                UPDATE crm_jobsheets
                SET items=%s, inspection_items=%s, extra_work=%s, updated_at=%s, synced_from='electron_full_sync'
                WHERE id=%s
                """,
                (
                    json.dumps(items, ensure_ascii=False) if not isinstance(items, str) else items,
                    json.dumps(insp, ensure_ascii=False) if isinstance(insp, (list, dict)) else insp,
                    json.dumps(extra, ensure_ascii=False) if isinstance(extra, (list, dict)) else extra,
                    now,
                    js["id"],
                ),
            )
            sheets_updated += 1

    conn.commit()

    c.execute(
        "SELECT COUNT(*) n, ROUND(SUM(COALESCE(credit_amount,credit,0)),2) cred "
        "FROM crm_vendor_ledger_entries WHERE deleted_at IS NULL AND entry_type='job_sheet'"
    )
    print("MySQL vendor job_sheet after", c.fetchone())
    c.execute(
        "SELECT COUNT(*) n, ROUND(SUM(COALESCE(credit_amount,credit,0)),2) cred "
        "FROM crm_labour_ledger_entries WHERE deleted_at IS NULL AND entry_type='job_sheet'"
    )
    print("MySQL labour job_sheet after", c.fetchone())
    print("jobsheets items filled", sheets_updated)

    # Top vendors by credit
    c.execute(
        """
        SELECT v.name, COUNT(*) n, ROUND(SUM(COALESCE(e.credit_amount,e.credit,0)),2) cred
        FROM crm_vendor_ledger_entries e
        JOIN crm_vendors v ON v.id=e.vendor_id
        WHERE e.deleted_at IS NULL AND e.entry_type='job_sheet'
        GROUP BY v.name
        ORDER BY cred DESC
        """
    )
    print("Vendor credits:")
    for r in c.fetchall():
        print(" ", r)

    c.execute(
        """
        SELECT l.name, COUNT(*) n, ROUND(SUM(COALESCE(e.credit_amount,e.credit,0)),2) cred
        FROM crm_labour_ledger_entries e
        JOIN crm_labour l ON l.id=e.labour_id
        WHERE e.deleted_at IS NULL AND e.entry_type='job_sheet'
        GROUP BY l.name
        ORDER BY cred DESC
        """
    )
    print("Labour credits:")
    for r in c.fetchall():
        print(" ", r)

    conn.close()
    print("DONE full electron→mysql job_sheet sync")


if __name__ == "__main__":
    main()
