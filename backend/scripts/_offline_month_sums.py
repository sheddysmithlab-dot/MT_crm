"""Summarize offline Electron CRM month totals May-Oct."""
from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(r"C:\malwa-crm\Data_base")


def load_list(path: Path):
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


def month_sum(rows, id_key):
    out = defaultdict(lambda: defaultdict(lambda: {"c": 0.0, "d": 0.0, "n": 0}))
    for r in rows:
        d = str(r.get("entry_date") or "")[:10]
        if not d or d < "2026-05-01" or d > "2026-10-31":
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


vendors = {v["id"]: (v.get("name") or "").strip() for v in load_list(ROOT / "vendors" / "vendors.json")}
labour = {l["id"]: (l.get("name") or "").strip() for l in load_list(ROOT / "labour" / "labour.json")}
print("OFFLINE_VENDORS", len(vendors))
for i, n in sorted(vendors.items(), key=lambda x: x[1]):
    print(f"  {i} | {n}")
print("OFFLINE_LABOUR", len(labour))
for i, n in sorted(labour.items(), key=lambda x: x[1]):
    print(f"  {i} | {n}")

vm = month_sum(load_list(ROOT / "vendors" / "vendor_ledger_entries.json"), "vendor_id")
lm = month_sum(load_list(ROOT / "labour" / "labour_ledger_entries.json"), "labour_id")

print("\n=== OFFLINE VENDOR MONTH TOTALS ===")
for pid, months in sorted(vm.items(), key=lambda x: vendors.get(x[0], x[0] or "")):
    print(vendors.get(pid, pid))
    for m, rec in sorted(months.items()):
        print(f"  {m} n={rec['n']} work={rec['c']:.2f} paid={rec['d']:.2f}")

print("\n=== OFFLINE LABOUR MONTH TOTALS ===")
for pid, months in sorted(lm.items(), key=lambda x: labour.get(x[0], x[0] or "")):
    print(labour.get(pid, pid))
    for m, rec in sorted(months.items()):
        print(f"  {m} n={rec['n']} earn={rec['c']:.2f} paid={rec['d']:.2f}")

# fudge-like offline rows
print("\n=== OFFLINE FUDGE/HISAB TEXT ===")
for label, path, id_key, names in [
    ("vendor", ROOT / "vendors" / "vendor_ledger_entries.json", "vendor_id", vendors),
    ("labour", ROOT / "labour" / "labour_ledger_entries.json", "labour_id", labour),
]:
    for r in load_list(path):
        text = " ".join(
            str(r.get(k) or "") for k in ("particulars", "work", "notes", "category")
        ).lower()
        if any(x in text for x in ("hisab", "hisaab", "barabar", "milane", "offline crm")):
            d = str(r.get("entry_date") or "")[:10]
            print(
                label,
                names.get(r.get(id_key), r.get(id_key)),
                d,
                money(r.get("debit_amount")) or money(r.get("debit")),
                money(r.get("credit_amount")) or money(r.get("credit")),
                text[:80],
                r.get("id"),
            )
