"""Final May/Jun/Jul Electron vs MySQL comparison."""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql

sys.stdout.reconfigure(encoding="utf-8")
ROOT = Path(r"C:\malwa-crm\Data_base")
BACKUP = ROOT / "malwa-crm-backup-2026-07-24T05-13-26-375Z.json"
TARGET = {"2026-05", "2026-06", "2026-07"}


def pick_month(row):
    for k in (
        "date",
        "entry_date",
        "voucher_date",
        "challan_date",
        "purchase_date",
        "receipt_date",
        "attendance_date",
        "transaction_date",
        "created_at",
        "createdAt",
    ):
        v = row.get(k)
        if v:
            s = str(v)[:7]
            if re.match(r"\d{4}-\d{2}", s):
                return s
    return None


def load_list(path):
    if not path or not Path(path).exists():
        return []
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    return [x for x in raw if isinstance(x, dict)] if isinstance(raw, list) else []


def merge(bak, live):
    by = {}
    for r in bak + live:
        if r.get("id"):
            by[str(r["id"])] = r
    return list(by.values())


def main():
    bak = json.loads(BACKUP.read_text(encoding="utf-8"))
    stores = [
        ("jobsheets", "crm_jobsheets", "date", ROOT / "jobs" / "jobsheets.json"),
        ("estimates", "crm_estimates", "date", ROOT / "jobs" / "estimates.json"),
        ("inspections", "crm_inspections", "date", ROOT / "jobs" / "inspections.json"),
        ("vendor_ledger_entries", "crm_vendor_ledger_entries", "entry_date", ROOT / "vendors" / "vendor_ledger_entries.json"),
        ("labour_ledger_entries", "crm_labour_ledger_entries", "entry_date", ROOT / "labour" / "labour_ledger_entries.json"),
        ("labour_attendance", "crm_labour_attendance", "date", ROOT / "labour" / "labour_attendance.json"),
        ("customer_ledger_entries", "crm_customer_ledger_entries", "entry_date", ROOT / "customer_ledger_entries.json"),
        ("supplier_ledger_entries", "crm_supplier_ledger_entries", "entry_date", ROOT / "supplier" / "supplier_ledger_entries.json"),
        ("vouchers", "crm_vouchers", "date", ROOT / "accounts" / "vouchers.json"),
        ("sell_challans", "crm_sell_challans", "date", ROOT / "accounts" / "sell_challans.json"),
        ("purchases", "crm_purchases", "date", ROOT / "accounts" / "purchases.json"),
        ("purchase_challans", "crm_purchase_challans", "date", ROOT / "accounts" / "purchase_challans.json"),
        ("gst_ledger", "crm_gst_ledger", "date", ROOT / "accounts" / "gst_ledger.json"),
        ("cash_receipts", "crm_cash_receipts", "date", ROOT / "cash_receipts.json"),
        ("stock_movements", "crm_stock_movements", "date", ROOT / "inventory" / "stock_movements.json"),
        ("invoices", "crm_invoices", "date", ROOT / "invoices.json"),
    ]

    env = Path(__file__).resolve().parents[1] / ".env"
    url = next(l.split("=", 1)[1].strip() for l in env.read_text(encoding="utf-8").splitlines() if l.startswith("DATABASE_URL="))
    raw = url.replace("mysql+pymysql://", "mysql://")
    p = urlparse(raw)
    conn = pymysql.connect(
        host=p.hostname,
        port=p.port or 3306,
        user=unquote(p.username or ""),
        password=unquote(p.password or ""),
        database=p.path.lstrip("/").split("?")[0],
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
    )
    c = conn.cursor()

    print(f"{'module':28} {'electron':>8} {'mysql':>8} {'May':>5} {'Jun':>5} {'Jul':>5}  status")
    for store, table, col, live in stores:
        rows = merge(bak.get(store) or [], load_list(live))
        e_months = Counter(pick_month(r) for r in rows if pick_month(r) in TARGET)
        e_total = sum(e_months.values())
        c.execute(
            f"""
            SELECT LEFT(CAST(`{col}` AS CHAR), 7) ym, COUNT(*) n
            FROM `{table}` WHERE deleted_at IS NULL
              AND `{col}` >= '2026-05-01' AND `{col}` < '2026-08-01'
            GROUP BY ym
            """
        )
        m_months = {r["ym"]: r["n"] for r in c.fetchall()}
        m_total = sum(m_months.values())
        ok = "OK" if m_total >= e_total * 0.9 else "LOW"
        print(
            f"{store:28} {e_total:8} {m_total:8} {m_months.get('2026-05',0):5} {m_months.get('2026-06',0):5} {m_months.get('2026-07',0):5}  {ok}"
        )
    conn.close()


if __name__ == "__main__":
    main()
