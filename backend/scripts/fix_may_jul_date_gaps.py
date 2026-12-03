"""Fix May-Jul sync gaps: purchases, gst_ledger, and null date columns."""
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
    if isinstance(raw, list):
        return [x for x in raw if isinstance(x, dict)]
    return []


def stable_id(raw) -> str:
    s = str(raw or "").strip()
    if len(s) == 36 and re.match(
        r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
        s,
    ):
        return s
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"malwa-electron:{s or uuid.uuid4()}"))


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
        "invoice_date",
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


def cols(cur, table):
    cur.execute(f"SHOW COLUMNS FROM `{table}`")
    return {r["Field"]: r["Type"] for r in cur.fetchall()}


def upsert(cur, table, columns, row, now):
    mysql_id = stable_id(row.get("id"))
    d = pick_date(row)
    payload = {"id": mysql_id}
    for col, typ in columns.items():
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
        elif col in ("voucher_date", "challan_date", "entry_date", "transaction_date") and d:
            payload[col] = d

    if "synced_from" in columns:
        payload["synced_from"] = SYNC_TAG
    if "updated_at" in columns:
        payload["updated_at"] = now
    if "created_at" in columns:
        payload["created_at"] = str(row.get("created_at") or row.get("createdAt") or now)[:19].replace("T", " ")
    if "deleted_at" in columns:
        payload["deleted_at"] = None

    # only known cols
    payload = {k: v for k, v in payload.items() if k in columns}
    cur.execute(f"SELECT id FROM `{table}` WHERE id=%s", (mysql_id,))
    if cur.fetchone():
        sets = [f"`{c}`=%({c})s" for c in payload if c != "id"]
        cur.execute(
            f"UPDATE `{table}` SET {', '.join(sets)} WHERE id=%(id)s",
            payload,
        )
        return "update"
    cur.execute(
        f"INSERT INTO `{table}` ({', '.join('`'+c+'`' for c in payload)}) "
        f"VALUES ({', '.join('%('+c+')s' for c in payload)})",
        payload,
    )
    return "insert"


def soft_delete_month(cur, table, date_cols, now):
    columns = cols(cur, table)
    for dc in date_cols:
        if dc not in columns:
            continue
        cur.execute(
            f"""
            UPDATE `{table}` SET deleted_at=%s, updated_at=%s
            WHERE deleted_at IS NULL
              AND (
                (`{dc}` >= '2026-05-01' AND `{dc}` < '2026-08-01')
                OR (`date` >= '2026-05-01' AND `date` < '2026-08-01')
              )
            """
            if "date" in columns and dc != "date"
            else f"""
            UPDATE `{table}` SET deleted_at=%s, updated_at=%s
            WHERE deleted_at IS NULL
              AND `{dc}` >= '2026-05-01' AND `{dc}` < '2026-08-01'
            """,
            (now, now),
        )
        print(f" soft-delete {table} via {dc}: {cur.rowcount}")
        return


def main():
    bak = json.loads(BACKUP.read_text(encoding="utf-8"))
    conn = load_db()
    cur = conn.cursor()
    now = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    jobs = [
        (
            "purchases",
            "crm_purchases",
            (bak.get("purchases") or []) + load_list(ROOT / "accounts" / "purchases.json"),
            ("date", "purchase_date", "bill_date", "created_at"),
        ),
        (
            "gst_ledger",
            "crm_gst_ledger",
            (bak.get("gst_ledger") or []) + load_list(ROOT / "accounts" / "gst_ledger.json"),
            ("date", "transaction_date", "entry_date"),
        ),
        (
            "vouchers",
            "crm_vouchers",
            (bak.get("vouchers") or []) + load_list(ROOT / "accounts" / "vouchers.json"),
            ("date", "voucher_date"),
        ),
        (
            "purchase_challans",
            "crm_purchase_challans",
            (bak.get("purchase_challans") or [])
            + load_list(ROOT / "accounts" / "purchase_challans.json"),
            ("date", "challan_date"),
        ),
        (
            "cash_receipts",
            "crm_cash_receipts",
            (bak.get("cash_receipts") or []) + load_list(ROOT / "cash_receipts.json"),
            ("date", "receipt_date"),
        ),
        (
            "labour_attendance",
            "crm_labour_attendance",
            (bak.get("labour_attendance") or [])
            + load_list(ROOT / "labour" / "labour_attendance.json"),
            ("date", "attendance_date"),
        ),
    ]

    for name, table, rows_in, date_cols in jobs:
        # dedupe by id
        by_id = {}
        for r in rows_in:
            if isinstance(r, dict) and r.get("id"):
                by_id[str(r["id"])] = r
        rows = [r for r in by_id.values() if in_target(r)]
        print(f"\n{name}: target rows {len(rows)}")
        if not rows:
            # debug first row dates
            sample = list(by_id.values())[:1]
            if sample:
                print(" sample keys", sorted(sample[0].keys()))
                print(" pick", pick_date(sample[0]))
            continue

        soft_delete_month(cur, table, date_cols, now)
        conn.commit()
        columns = cols(cur, table)
        ins = upd = err = 0
        for r in rows:
            try:
                a = upsert(cur, table, columns, r, now)
                if a == "insert":
                    ins += 1
                else:
                    upd += 1
                conn.commit()
            except Exception as e:
                err += 1
                conn.rollback()
                if err <= 3:
                    print("  err", r.get("id"), e)
        print(f"  insert={ins} update={upd} err={err}")

    # Backfill null date from sibling columns where possible
    backfills = [
        ("crm_vouchers", "date", "voucher_date"),
        ("crm_purchase_challans", "date", "challan_date"),
        ("crm_cash_receipts", "date", "receipt_date"),
        ("crm_gst_ledger", "date", "transaction_date"),
        ("crm_labour_attendance", "date", "attendance_date"),
    ]
    for table, dest, src in backfills:
        try:
            cset = cols(cur, table)
            if dest not in cset or src not in cset:
                continue
            cur.execute(
                f"""
                UPDATE `{table}`
                SET `{dest}` = `{src}`, updated_at=%s
                WHERE deleted_at IS NULL
                  AND (`{dest}` IS NULL OR CAST(`{dest}` AS CHAR) IN ('', 'None'))
                  AND `{src}` IS NOT NULL
                  AND `{src}` >= '2026-05-01' AND `{src}` < '2026-08-01'
                """,
                (now,),
            )
            print(f"backfill {table}.{dest} from {src}: {cur.rowcount}")
            conn.commit()
        except Exception as e:
            print("backfill skip", table, e)
            conn.rollback()

    print("\n=== VERIFY ===")
    for table, col in [
        ("crm_purchases", "date"),
        ("crm_gst_ledger", "date"),
        ("crm_vouchers", "date"),
        ("crm_purchase_challans", "date"),
        ("crm_cash_receipts", "date"),
        ("crm_labour_attendance", "date"),
        ("crm_vendor_ledger_entries", "entry_date"),
        ("crm_labour_ledger_entries", "entry_date"),
        ("crm_jobsheets", "date"),
        ("crm_sell_challans", "date"),
        ("crm_customer_ledger_entries", "entry_date"),
        ("crm_stock_movements", "date"),
    ]:
        try:
            cur.execute(
                f"""
                SELECT LEFT(CAST(`{col}` AS CHAR), 7) ym, COUNT(*) n
                FROM `{table}`
                WHERE deleted_at IS NULL
                  AND `{col}` >= '2026-05-01' AND `{col}` < '2026-08-01'
                GROUP BY ym ORDER BY ym
                """
            )
            print(table, cur.fetchall())
        except Exception as e:
            print(table, e)

    conn.close()


if __name__ == "__main__":
    main()
