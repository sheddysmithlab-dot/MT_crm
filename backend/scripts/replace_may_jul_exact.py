"""Replace May-Jul rows with exact Electron set (no MySQL leftovers)."""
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
ROOT = Path(r"C:\malwa-crm\Data_base")
BACKUP = ROOT / "malwa-crm-backup-2026-07-24T05-13-26-375Z.json"
SYNC_TAG = "electron_may_jul_full"
TARGET = {"2026-05", "2026-06", "2026-07"}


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


def load_list(path: Path):
    if not path.exists():
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    return [x for x in raw if isinstance(x, dict)] if isinstance(raw, list) else []


def stable_id(raw) -> str:
    s = str(raw or "").strip()
    if len(s) == 36 and re.match(
        r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
        s,
    ):
        return s
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"malwa-electron:{s}"))


def pick_date(row: dict) -> str | None:
    for k in (
        "date",
        "entry_date",
        "voucher_date",
        "challan_date",
        "purchase_date",
        "receipt_date",
        "attendance_date",
        "transaction_date",
        "bill_date",
        "created_at",
        "createdAt",
    ):
        v = row.get(k)
        if v:
            s = str(v).replace("T", " ")[:10]
            if re.match(r"\d{4}-\d{2}-\d{2}", s):
                return s
    return None


def in_target(row: dict) -> bool:
    d = pick_date(row)
    return bool(d and d[:7] in TARGET)


def table_cols(cur, table):
    cur.execute(f"SHOW COLUMNS FROM `{table}`")
    return {r["Field"]: r["Type"] for r in cur.fetchall()}


def wipe_may_jul(cur, table, date_cols, now):
    cols = table_cols(cur, table)
    parts = []
    args = []
    for dc in date_cols:
        if dc in cols:
            parts.append(f"(`{dc}` >= %s AND `{dc}` < %s)")
            args.extend(["2026-05-01", "2026-08-01"])
    if not parts:
        return 0
    sql = f"""
      UPDATE `{table}` SET deleted_at=%s, updated_at=%s
      WHERE deleted_at IS NULL AND ({' OR '.join(parts)})
    """
    cur.execute(sql, (now, now, *args))
    return cur.rowcount


def upsert(cur, table, columns, row, now):
    mysql_id = stable_id(row.get("id"))
    d = pick_date(row)
    payload = {"id": mysql_id}
    for col in columns:
        if col in ("id", "created_at", "updated_at", "deleted_at"):
            continue
        if col == "synced_from":
            payload[col] = SYNC_TAG
            continue
        if col == "date" and d:
            payload[col] = d
            continue
        if col in row:
            val = row[col]
            if isinstance(val, (dict, list)):
                val = json.dumps(val, ensure_ascii=False, default=str)
            payload[col] = val
        elif col in ("voucher_date", "challan_date", "entry_date", "transaction_date", "attendance_date", "receipt_date") and d:
            payload[col] = d
    if "synced_from" in columns:
        payload["synced_from"] = SYNC_TAG
    if "updated_at" in columns:
        payload["updated_at"] = now
    if "created_at" in columns:
        payload["created_at"] = str(row.get("created_at") or row.get("createdAt") or now)[:19].replace("T", " ")
    if "deleted_at" in columns:
        payload["deleted_at"] = None
    payload = {k: v for k, v in payload.items() if k in columns}

    cur.execute(f"SELECT id FROM `{table}` WHERE id=%s", (mysql_id,))
    if cur.fetchone():
        sets = [f"`{c}`=%({c})s" for c in payload if c != "id"]
        cur.execute(f"UPDATE `{table}` SET {', '.join(sets)} WHERE id=%(id)s", payload)
        return "update"
    cur.execute(
        f"INSERT INTO `{table}` ({', '.join('`'+c+'`' for c in payload)}) VALUES ({', '.join('%('+c+')s' for c in payload)})",
        payload,
    )
    return "insert"


def main():
    bak = json.loads(BACKUP.read_text(encoding="utf-8"))
    conn = load_db()
    cur = conn.cursor()
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    jobs = [
        (
            "vouchers",
            "crm_vouchers",
            (bak.get("vouchers") or []) + load_list(ROOT / "accounts" / "vouchers.json"),
            ("date", "voucher_date"),
        ),
        (
            "cash_receipts",
            "crm_cash_receipts",
            (bak.get("cash_receipts") or []) + load_list(ROOT / "cash_receipts.json"),
            ("date", "receipt_date"),
        ),
        (
            "gst_ledger",
            "crm_gst_ledger",
            (bak.get("gst_ledger") or []) + load_list(ROOT / "accounts" / "gst_ledger.json"),
            ("date", "transaction_date", "entry_date"),
        ),
        (
            "labour_attendance",
            "crm_labour_attendance",
            (bak.get("labour_attendance") or []) + load_list(ROOT / "labour" / "labour_attendance.json"),
            ("date", "attendance_date"),
        ),
        (
            "purchases",
            "crm_purchases",
            (bak.get("purchases") or []) + load_list(ROOT / "accounts" / "purchases.json"),
            ("date", "purchase_date", "bill_date", "created_at"),
        ),
        (
            "purchase_challans",
            "crm_purchase_challans",
            (bak.get("purchase_challans") or []) + load_list(ROOT / "accounts" / "purchase_challans.json"),
            ("date", "challan_date"),
        ),
    ]

    for name, table, rows_in, date_cols in jobs:
        by_id = {}
        for r in rows_in:
            if isinstance(r, dict) and r.get("id"):
                by_id[str(r["id"])] = r
        rows = [r for r in by_id.values() if in_target(r)]
        wiped = wipe_may_jul(cur, table, date_cols, now)
        conn.commit()
        columns = table_cols(cur, table)
        ins = upd = err = 0
        for r in rows:
            try:
                a = upsert(cur, table, columns, r, now)
                ins += a == "insert"
                upd += a == "update"
                conn.commit()
            except Exception as e:
                err += 1
                conn.rollback()
                if err <= 2:
                    print(name, "err", e)
        print(f"{name}: electron={len(rows)} wiped={wiped} insert={ins} update={upd} err={err}")

    print("\nVERIFY")
    for table, col in [
        ("crm_vouchers", "date"),
        ("crm_cash_receipts", "date"),
        ("crm_gst_ledger", "date"),
        ("crm_labour_attendance", "date"),
        ("crm_purchases", "date"),
        ("crm_purchase_challans", "date"),
    ]:
        cur.execute(
            f"""
            SELECT LEFT(CAST(`{col}` AS CHAR), 7) ym, COUNT(*) n
            FROM `{table}` WHERE deleted_at IS NULL
              AND `{col}` >= '2026-05-01' AND `{col}` < '2026-08-01'
            GROUP BY ym ORDER BY ym
            """
        )
        print(table, cur.fetchall())
    conn.close()


if __name__ == "__main__":
    main()
