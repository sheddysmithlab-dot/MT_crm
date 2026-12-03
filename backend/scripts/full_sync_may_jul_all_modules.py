"""One-time sync: Electron May/Jun/Jul data → Hostinger MySQL (all modules).

Primary source: C:\\malwa-crm\\Data_base\\malwa-crm-backup-2026-07-24T05-13-26-375Z.json
Merged with live Data_base JSON files (newer updated_at wins).

Upserts masters fully; transactional rows for 2026-05 / 2026-06 / 2026-07.
Does NOT wipe payment rows outside this import; uses INSERT/UPDATE by id.
"""
from __future__ import annotations

import json
import re
import sys
import uuid
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

sys.stdout.reconfigure(encoding="utf-8")

DRY_RUN = False
ELECTRON_ROOT = Path(r"C:\malwa-crm\Data_base")
BACKUP = ELECTRON_ROOT / "malwa-crm-backup-2026-07-24T05-13-26-375Z.json"
TARGET_MONTHS = {"2026-05", "2026-06", "2026-07"}
SYNC_TAG = "electron_may_jul_full"

# store → (mysql table, live file path or None, date fields for month filter)
# masters: date_fields=None → upsert ALL rows
STORE_MAP = {
    "customers": ("crm_customers", ELECTRON_ROOT / "customers.json", None),
    "vendors": ("crm_vendors", ELECTRON_ROOT / "vendors" / "vendors.json", None),
    "labour": ("crm_labour", ELECTRON_ROOT / "labour" / "labour.json", None),
    "suppliers": ("crm_suppliers", ELECTRON_ROOT / "supplier" / "suppliers.json", None),
    "inventory_categories": (
        "crm_inventory_categories",
        ELECTRON_ROOT / "inventory" / "inventory_categories.json",
        None,
    ),
    "inventory_items": (
        "crm_inventory_items",
        ELECTRON_ROOT / "inventory" / "inventory_items.json",
        None,
    ),
    "jobsheets": ("crm_jobsheets", ELECTRON_ROOT / "jobs" / "jobsheets.json", ("date",)),
    "estimates": ("crm_estimates", ELECTRON_ROOT / "jobs" / "estimates.json", ("date",)),
    "inspections": ("crm_inspections", ELECTRON_ROOT / "jobs" / "inspections.json", ("date",)),
    "invoices": ("crm_invoices", ELECTRON_ROOT / "invoices.json", ("date", "invoice_date")),
    "vendor_ledger_entries": (
        "crm_vendor_ledger_entries",
        ELECTRON_ROOT / "vendors" / "vendor_ledger_entries.json",
        ("entry_date", "date"),
    ),
    "labour_ledger_entries": (
        "crm_labour_ledger_entries",
        ELECTRON_ROOT / "labour" / "labour_ledger_entries.json",
        ("entry_date", "date"),
    ),
    "labour_attendance": (
        "crm_labour_attendance",
        ELECTRON_ROOT / "labour" / "labour_attendance.json",
        ("date", "attendance_date", "entry_date"),
    ),
    "customer_ledger_entries": (
        "crm_customer_ledger_entries",
        ELECTRON_ROOT / "customer_ledger_entries.json",
        ("entry_date", "date"),
    ),
    "supplier_ledger_entries": (
        "crm_supplier_ledger_entries",
        ELECTRON_ROOT / "supplier" / "supplier_ledger_entries.json",
        ("entry_date", "date"),
    ),
    "vouchers": (
        "crm_vouchers",
        ELECTRON_ROOT / "accounts" / "vouchers.json",
        ("date", "voucher_date"),
    ),
    "sell_challans": (
        "crm_sell_challans",
        ELECTRON_ROOT / "accounts" / "sell_challans.json",
        ("date", "challan_date"),
    ),
    "purchases": (
        "crm_purchases",
        ELECTRON_ROOT / "accounts" / "purchases.json",
        ("date", "purchase_date"),
    ),
    "purchase_challans": (
        "crm_purchase_challans",
        ELECTRON_ROOT / "accounts" / "purchase_challans.json",
        ("date", "challan_date"),
    ),
    "purchase_items": (
        "crm_purchase_items",
        ELECTRON_ROOT / "accounts" / "purchase_items.json",
        ("created_at", "date"),
    ),
    "purchase_challan_items": (
        "crm_purchase_challan_items",
        ELECTRON_ROOT / "accounts" / "purchase_challan_items.json",
        ("created_at", "date"),
    ),
    "gst_ledger": (
        "crm_gst_ledger",
        ELECTRON_ROOT / "accounts" / "gst_ledger.json",
        ("date", "entry_date"),
    ),
    "cash_receipts": (
        "crm_cash_receipts",
        ELECTRON_ROOT / "cash_receipts.json",
        ("date", "receipt_date"),
    ),
    "stock_movements": (
        "crm_stock_movements",
        ELECTRON_ROOT / "inventory" / "stock_movements.json",
        ("date", "created_at"),
    ),
    "rate_list_memory": (
        "crm_rate_list_memory",
        ELECTRON_ROOT / "settings" / "rate_list_memory.json",
        ("created_at", "updated_at", "date"),
    ),
    "rate_history": (
        "crm_rate_history",
        ELECTRON_ROOT / "settings" / "rate_history.json",
        ("created_at", "date"),
    ),
}

# Columns that must be JSON-serialized when value is list/dict
JSONISH_HINTS = {
    "items",
    "inspection_items",
    "extra_work",
    "data_json",
    "permissions",
    "meta",
    "lines",
    "details",
    "payload",
    "value",
}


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


def load_json_list(path: Path | None):
    if not path or not path.exists():
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(raw, list):
        return [x for x in raw if isinstance(x, dict)]
    if isinstance(raw, dict):
        for k in ("data", "records", "items", "rows"):
            if isinstance(raw.get(k), list):
                return [x for x in raw[k] if isinstance(x, dict)]
        vals = list(raw.values())
        if vals and all(isinstance(v, dict) for v in vals):
            return vals
    return []


def parse_ts(v) -> str:
    if not v:
        return ""
    return str(v).replace("T", " ")[:26]


def row_month(row: dict, date_fields: tuple[str, ...] | None) -> str | None:
    fields = date_fields or (
        "entry_date",
        "date",
        "invoice_date",
        "voucher_date",
        "challan_date",
        "purchase_date",
        "receipt_date",
        "attendance_date",
        "created_at",
        "createdAt",
        "updated_at",
    )
    for k in fields:
        v = row.get(k)
        if v:
            s = str(v)[:7]
            if re.match(r"\d{4}-\d{2}", s):
                return s
    return None


def in_target_month(row: dict, date_fields) -> bool:
    m = row_month(row, date_fields)
    return m in TARGET_MONTHS


def stable_uuid_from(text: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"malwa-electron:{text}"))


def normalize_id(raw) -> tuple[str, str | None]:
    """Return (mysql_id, original_id_if_replaced)."""
    s = str(raw or "").strip()
    if len(s) == 36 and re.match(
        r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
        s,
    ):
        return s, None
    if not s:
        return str(uuid.uuid4()), None
    return stable_uuid_from(s), s


def merge_rows(backup_rows: list, live_rows: list) -> list[dict]:
    by_id: dict[str, dict] = {}
    for r in backup_rows + live_rows:
        rid = str(r.get("id") or "").strip()
        if not rid:
            # synthesize from content
            rid = stable_uuid_from(json.dumps(r, sort_keys=True, default=str)[:500])
            r = {**r, "id": rid}
        prev = by_id.get(rid)
        if not prev:
            by_id[rid] = r
            continue
        # newer updated_at wins
        if parse_ts(r.get("updated_at") or r.get("updatedAt")) >= parse_ts(
            prev.get("updated_at") or prev.get("updatedAt")
        ):
            by_id[rid] = r
    return list(by_id.values())


def get_table_columns(cursor, table: str) -> dict[str, str]:
    cursor.execute(f"SHOW COLUMNS FROM `{table}`")
    return {r["Field"]: r["Type"] for r in cursor.fetchall()}


def coerce_value(col: str, typ: str, value):
    if value is None:
        return None
    t = typ.lower()
    if col in JSONISH_HINTS or "json" in t:
        if isinstance(value, (dict, list)):
            return json.dumps(value, ensure_ascii=False, default=str)
        return value
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, default=str)
    if "int" in t or t.startswith("tinyint") or t.startswith("bigint"):
        if isinstance(value, bool):
            return 1 if value else 0
        try:
            return int(float(value))
        except Exception:
            return None
    if any(x in t for x in ("decimal", "float", "double", "numeric")):
        try:
            return float(value)
        except Exception:
            return None
    if "date" in t or "time" in t:
        s = str(value).replace("T", " ").strip()
        if not s or s.lower() in ("null", "none"):
            return None
        return s[:19] if "datetime" in t or "timestamp" in t else s[:10]
    # string
    if isinstance(value, bool):
        return "true" if value else "false"
    return value


def upsert_row(cursor, table: str, columns: dict[str, str], row: dict, now: str) -> str:
    raw_id = row.get("id")
    mysql_id, original = normalize_id(raw_id)

    payload = {}
    for col, typ in columns.items():
        if col == "id":
            payload[col] = mysql_id
            continue
        if col in ("created_at", "updated_at"):
            continue
        if col == "deleted_at":
            # never import as deleted
            payload[col] = None
            continue
        if col == "synced_from":
            payload[col] = SYNC_TAG
            continue
        if col not in row and col not in ("notes", "data_json"):
            continue
        val = row.get(col)
        if col == "notes" and original:
            extra = f"electron_id={original}"
            val = f"{val} | {extra}" if val else extra
        if col == "data_json" and val is None:
            # stash unknown keys optionally skipped
            continue
        payload[col] = coerce_value(col, typ, val)

    payload["id"] = mysql_id
    if "synced_from" in columns:
        payload["synced_from"] = SYNC_TAG
    if "updated_at" in columns:
        payload["updated_at"] = now
    if "created_at" in columns:
        payload["created_at"] = coerce_value("created_at", columns["created_at"], row.get("created_at") or row.get("createdAt")) or now
    if "deleted_at" in columns:
        payload["deleted_at"] = None

    cols = [c for c in payload.keys() if c in columns]
    cursor.execute(f"SELECT id FROM `{table}` WHERE id=%s", (mysql_id,))
    exists = cursor.fetchone()
    if exists:
        sets = [f"`{c}`=%({c})s" for c in cols if c != "id"]
        if not sets:
            return "skip"
        cursor.execute(
            f"UPDATE `{table}` SET {', '.join(sets)} WHERE id=%(id)s",
            {c: payload[c] for c in cols},
        )
        return "update"
    cursor.execute(
        f"INSERT INTO `{table}` ({', '.join('`'+c+'`' for c in cols)}) "
        f"VALUES ({', '.join('%('+c+')s' for c in cols)})",
        {c: payload[c] for c in cols},
    )
    return "insert"


def main():
    print("Loading backup…", BACKUP.name)
    backup = json.loads(BACKUP.read_text(encoding="utf-8"))
    if not isinstance(backup, dict):
        raise SystemExit("Backup is not a dict of stores")

    conn = load_db()
    cur = conn.cursor()
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    summary = {}

    for store, (table, live_path, date_fields) in STORE_MAP.items():
        try:
            cur.execute(f"SELECT 1 FROM `{table}` LIMIT 1")
        except Exception as e:
            print(f"SKIP {store} — table missing: {e}")
            continue

        bak_rows = [x for x in (backup.get(store) or []) if isinstance(x, dict)]
        live_rows = load_json_list(live_path)
        merged = merge_rows(bak_rows, live_rows)

        if date_fields is None:
            rows = merged  # masters: all
        else:
            rows = [r for r in merged if in_target_month(r, date_fields)]

        columns = get_table_columns(cur, table)
        ins = upd = err = 0
        errors = []

        # For dated modules: replace MySQL May–Jul rows with Electron so UI matches 1:1
        if date_fields is not None and not DRY_RUN and rows:
            date_col = None
            for cand in date_fields:
                if cand in columns:
                    date_col = cand
                    break
            if date_col is None and "created_at" in columns:
                date_col = "created_at"
            if date_col:
                try:
                    cur.execute(
                        f"""
                        UPDATE `{table}`
                        SET deleted_at=%s, updated_at=%s
                        WHERE deleted_at IS NULL
                          AND `{date_col}` >= '2026-05-01'
                          AND `{date_col}` < '2026-08-01'
                        """,
                        (now, now),
                    )
                    print(f"  soft-deleted existing May-Jul in {table}: {cur.rowcount}")
                    conn.commit()
                except Exception as e:
                    print(f"  soft-delete skip {table}: {e}")
                    try:
                        conn.rollback()
                    except Exception:
                        pass

        for r in rows:
            try:
                if DRY_RUN:
                    continue
                action = upsert_row(cur, table, columns, r, now)
                if action == "insert":
                    ins += 1
                elif action == "update":
                    upd += 1
                # commit per row so one failure cannot wipe the batch
                conn.commit()
            except Exception as e:
                err += 1
                if len(errors) < 5:
                    errors.append(f"{r.get('id')}: {e}")
                try:
                    conn.rollback()
                except Exception:
                    pass
                continue

        summary[store] = {
            "candidates": len(rows),
            "insert": ins,
            "update": upd,
            "error": err,
            "errors": errors,
        }
        print(
            f"{store:28} candidates={len(rows):4} insert={ins:4} update={upd:4} err={err}"
            + (f" sample={errors[0]}" if errors else "")
        )

    # Also merge JobSheetStep.json if richer than jobsheets for May-Jul
    try:
        step_rows = load_json_list(ELECTRON_ROOT / "jobs" / "JobSheetStep.json")
        if step_rows:
            columns = get_table_columns(cur, "crm_jobsheets")
            extra = [r for r in step_rows if in_target_month(r, ("date",))]
            ins = upd = err = 0
            for r in extra:
                try:
                    if DRY_RUN:
                        continue
                    action = upsert_row(cur, "crm_jobsheets", columns, r, now)
                    if action == "insert":
                        ins += 1
                    elif action == "update":
                        upd += 1
                    conn.commit()
                except Exception as e:
                    err += 1
                    try:
                        conn.rollback()
                    except Exception:
                        pass
            print(f"{'JobSheetStep.json':28} candidates={len(extra):4} insert={ins:4} update={upd:4} err={err}")
    except Exception as e:
        print("JobSheetStep merge skip", e)

    print("\n=== DONE ===")
    print(json.dumps(summary, indent=2, default=str))
    conn.close()


if __name__ == "__main__":
    main()
