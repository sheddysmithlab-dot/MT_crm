"""Compare offline Electron month totals vs live MySQL for vendors + labour."""
from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

from sqlalchemy import text

from app.db.session import SessionLocal

# Offline JSON is copied into container at /tmp/offline_crm/
OFFLINE = Path("/tmp/offline_crm")
FROM_D, TO_D = "2026-05-01", "2026-10-31"


def load_list(path: Path):
    if not path.exists():
        print("MISSING", path)
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(raw, list):
        return raw
    if isinstance(raw, dict):
        for k in ("data", "records", "items", "rows"):
            if isinstance(raw.get(k), list):
                return raw[k]
    return []


def money(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def offline_months(rows, id_key):
    out = defaultdict(lambda: defaultdict(lambda: {"c": 0.0, "d": 0.0, "n": 0}))
    for r in rows:
        d = str(r.get("entry_date") or "")[:10]
        if not d or d < FROM_D or d > TO_D:
            continue
        pid = r.get(id_key)
        if not pid:
            continue
        c = money(r.get("credit_amount")) or money(r.get("credit"))
        dbt = money(r.get("debit_amount")) or money(r.get("debit"))
        m = d[:7]
        out[pid][m]["c"] += c
        out[pid][m]["d"] += dbt
        out[pid][m]["n"] += 1
    return out


db = SessionLocal()
try:
    vendors = {
        r["id"]: (r["name"] or "").strip()
        for r in db.execute(text("SELECT id, name FROM crm_vendors WHERE deleted_at IS NULL")).mappings()
    }
    labour = {
        r["id"]: (r["name"] or "").strip()
        for r in db.execute(text("SELECT id, name FROM crm_labour WHERE deleted_at IS NULL")).mappings()
    }

    off_v = offline_months(load_list(OFFLINE / "vendors" / "vendor_ledger_entries.json"), "vendor_id")
    off_l = offline_months(load_list(OFFLINE / "labour" / "labour_ledger_entries.json"), "labour_id")

    def live_months(table, id_col):
        rows = db.execute(
            text(
                f"""
                SELECT {id_col} pid, LEFT(CAST(entry_date AS CHAR),10) d,
                       COALESCE(credit_amount, credit, 0) c,
                       COALESCE(debit_amount, debit, 0) dbt
                FROM {table}
                WHERE deleted_at IS NULL
                  AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
                """
            ),
            {"a": FROM_D, "b": TO_D},
        ).mappings().all()
        out = defaultdict(lambda: defaultdict(lambda: {"c": 0.0, "d": 0.0, "n": 0}))
        for r in rows:
            m = str(r["d"])[:7]
            out[r["pid"]][m]["c"] += money(r["c"])
            out[r["pid"]][m]["d"] += money(r["dbt"])
            out[r["pid"]][m]["n"] += 1
        return out

    live_v = live_months("crm_vendor_ledger_entries", "vendor_id")
    live_l = live_months("crm_labour_ledger_entries", "labour_id")

    print("=== VENDOR OFFLINE vs LIVE (only months present in offline) ===")
    for pid in sorted(set(off_v) | set(live_v), key=lambda x: vendors.get(x, x or "")):
        name = vendors.get(pid, pid)
        months = sorted(set(off_v.get(pid, {})) | set(live_v.get(pid, {})))
        printed = False
        for m in months:
            o = off_v.get(pid, {}).get(m)
            l = live_v.get(pid, {}).get(m, {"c": 0.0, "d": 0.0, "n": 0})
            if not o:
                continue  # offline missing month — skip (live newer)
            dw = l["c"] - o["c"]
            dp = l["d"] - o["d"]
            if abs(dw) < 0.05 and abs(dp) < 0.05:
                flag = "OK"
            else:
                flag = "DIFF"
            if not printed:
                print(name, pid)
                printed = True
            print(
                f"  {m} {flag} off n={o['n']} w={o['c']:.2f} p={o['d']:.2f} | "
                f"live n={l['n']} w={l['c']:.2f} p={l['d']:.2f} | dW={dw:.2f} dP={dp:.2f}"
            )

    print("\n=== LABOUR OFFLINE vs LIVE (only months present in offline) ===")
    for pid in sorted(set(off_l) | set(live_l), key=lambda x: labour.get(x, x or "")):
        name = labour.get(pid, pid)
        months = sorted(set(off_l.get(pid, {})) | set(live_l.get(pid, {})))
        printed = False
        for m in months:
            o = off_l.get(pid, {}).get(m)
            l = live_l.get(pid, {}).get(m, {"c": 0.0, "d": 0.0, "n": 0})
            if not o:
                continue
            dw = l["c"] - o["c"]
            dp = l["d"] - o["d"]
            if abs(dw) < 0.05 and abs(dp) < 0.05:
                flag = "OK"
            else:
                flag = "DIFF"
            if not printed:
                print(name, pid)
                printed = True
            print(
                f"  {m} {flag} off n={o['n']} e={o['c']:.2f} p={o['d']:.2f} | "
                f"live n={l['n']} e={l['c']:.2f} p={l['d']:.2f} | dE={dw:.2f} dP={dp:.2f}"
            )
finally:
    db.close()
