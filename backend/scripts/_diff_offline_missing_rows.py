"""Find offline ledger rows missing/soft-deleted on live; also line-level work diffs.

Focus: labour + vendors May-Aug (offline coverage). Skip SHANU (PDF-reconciled).
"""
from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

from sqlalchemy import text

from app.db.session import SessionLocal

OFFLINE = Path("/tmp/offline_crm")
FROM_D, TO_D = "2026-05-01", "2026-08-31"
SKIP_VENDORS = {"d6ffb705-755a-4fbb-8ef7-104ff37b565d"}  # PDF truth


def load_list(path: Path):
    raw = json.loads(path.read_text(encoding="utf-8"))
    return raw if isinstance(raw, list) else []


def money(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def day(v):
    return str(v or "")[:10]


db = SessionLocal()
try:
    vendors = {
        r["id"]: (r["name"] or "").strip()
        for r in db.execute(text("SELECT id, name, deleted_at FROM crm_vendors")).mappings()
    }
    labour_names = {
        r["id"]: (r["name"] or "").strip()
        for r in db.execute(text("SELECT id, name, deleted_at FROM crm_labour")).mappings()
    }

    # ---- LABOUR missing by id ----
    off_l = [
        r
        for r in load_list(OFFLINE / "labour" / "labour_ledger_entries.json")
        if FROM_D <= day(r.get("entry_date")) <= TO_D
    ]
    live_l = {
        r["id"]: r
        for r in db.execute(
            text(
                """
                SELECT id, labour_id, entry_date, deleted_at,
                       COALESCE(credit_amount, credit, 0) c,
                       COALESCE(debit_amount, debit, 0) d,
                       entry_type, particulars
                FROM crm_labour_ledger_entries
                WHERE LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
                """
            ),
            {"a": FROM_D, "b": TO_D},
        ).mappings()
    }

    missing_l = []
    soft_l = []
    for r in off_l:
        rid = r.get("id")
        if not rid:
            continue
        live = live_l.get(rid)
        if live is None:
            missing_l.append(r)
        elif live["deleted_at"] is not None:
            soft_l.append((r, live))

    print("LABOUR_OFFLINE_ROWS", len(off_l))
    print("LABOUR_MISSING_ON_LIVE", len(missing_l))
    print("LABOUR_SOFT_DELETED_ON_LIVE", len(soft_l))

    by_lab = defaultdict(lambda: {"n": 0, "c": 0.0, "d": 0.0, "samples": []})
    for r in missing_l:
        lid = r.get("labour_id")
        by_lab[lid]["n"] += 1
        by_lab[lid]["c"] += money(r.get("credit_amount"))
        by_lab[lid]["d"] += money(r.get("debit_amount"))
        if len(by_lab[lid]["samples"]) < 5:
            by_lab[lid]["samples"].append(
                f"{day(r.get('entry_date'))}|{r.get('entry_type')}|c{money(r.get('credit_amount'))}|d{money(r.get('debit_amount'))}|{(r.get('particulars') or '')[:40]}|{r.get('id')}"
            )
    print("\n=== LABOUR MISSING BY PERSON ===")
    for lid, rec in sorted(by_lab.items(), key=lambda x: labour_names.get(x[0], x[0] or "")):
        print(labour_names.get(lid, lid), "n=", rec["n"], "earn=", round(rec["c"], 2), "paid=", round(rec["d"], 2))
        for s in rec["samples"]:
            print(" ", s)

    by_soft = defaultdict(lambda: {"n": 0, "c": 0.0, "d": 0.0, "samples": []})
    for r, live in soft_l:
        lid = r.get("labour_id")
        by_soft[lid]["n"] += 1
        by_soft[lid]["c"] += money(r.get("credit_amount"))
        by_soft[lid]["d"] += money(r.get("debit_amount"))
        if len(by_soft[lid]["samples"]) < 5:
            by_soft[lid]["samples"].append(
                f"{day(r.get('entry_date'))}|{r.get('entry_type')}|c{money(r.get('credit_amount'))}|d{money(r.get('debit_amount'))}|{r.get('id')}"
            )
    print("\n=== LABOUR SOFT-DELETED BY PERSON ===")
    for lid, rec in sorted(by_soft.items(), key=lambda x: labour_names.get(x[0], x[0] or "")):
        print(labour_names.get(lid, lid), "n=", rec["n"], "earn=", round(rec["c"], 2), "paid=", round(rec["d"], 2))
        for s in rec["samples"]:
            print(" ", s)

    # ---- VENDOR missing by id ----
    off_v = [
        r
        for r in load_list(OFFLINE / "vendors" / "vendor_ledger_entries.json")
        if FROM_D <= day(r.get("entry_date")) <= TO_D
        and r.get("vendor_id") not in SKIP_VENDORS
    ]
    live_v = {
        r["id"]: r
        for r in db.execute(
            text(
                """
                SELECT id, vendor_id, entry_date, deleted_at,
                       COALESCE(credit_amount, credit, 0) c,
                       COALESCE(debit_amount, debit, 0) d,
                       entry_type, vehicle_no, work, particulars
                FROM crm_vendor_ledger_entries
                WHERE LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
                """
            ),
            {"a": FROM_D, "b": TO_D},
        ).mappings()
    }

    missing_v = []
    soft_v = []
    amount_mismatch = []
    for r in off_v:
        rid = r.get("id")
        if not rid:
            continue
        live = live_v.get(rid)
        oc = money(r.get("credit_amount")) or money(r.get("credit"))
        od = money(r.get("debit_amount")) or money(r.get("debit"))
        if live is None:
            missing_v.append(r)
        elif live["deleted_at"] is not None:
            soft_v.append((r, live))
        else:
            lc = money(live["c"])
            ld = money(live["d"])
            if abs(oc - lc) > 0.05 or abs(od - ld) > 0.05:
                amount_mismatch.append((r, live, oc, od, lc, ld))

    print("\nVENDOR_OFFLINE_ROWS", len(off_v))
    print("VENDOR_MISSING_ON_LIVE", len(missing_v))
    print("VENDOR_SOFT_DELETED_ON_LIVE", len(soft_v))
    print("VENDOR_AMOUNT_MISMATCH_SAME_ID", len(amount_mismatch))

    by_v = defaultdict(lambda: {"n": 0, "c": 0.0, "d": 0.0, "samples": []})
    for r in missing_v:
        vid = r.get("vendor_id")
        by_v[vid]["n"] += 1
        by_v[vid]["c"] += money(r.get("credit_amount")) or money(r.get("credit"))
        by_v[vid]["d"] += money(r.get("debit_amount")) or money(r.get("debit"))
        if len(by_v[vid]["samples"]) < 5:
            by_v[vid]["samples"].append(
                f"{day(r.get('entry_date'))}|{(r.get('vehicle_no') or '-')[:14]}|c{money(r.get('credit_amount')) or money(r.get('credit'))}|d{money(r.get('debit_amount')) or money(r.get('debit'))}|{r.get('id')}"
            )
    print("\n=== VENDOR MISSING BY PERSON ===")
    for vid, rec in sorted(by_v.items(), key=lambda x: vendors.get(x[0], x[0] or "")):
        print(vendors.get(vid, vid), "n=", rec["n"], "work=", round(rec["c"], 2), "paid=", round(rec["d"], 2))
        for s in rec["samples"]:
            print(" ", s)

    by_vs = defaultdict(lambda: {"n": 0, "c": 0.0, "d": 0.0, "samples": []})
    for r, live in soft_v:
        vid = r.get("vendor_id")
        by_vs[vid]["n"] += 1
        by_vs[vid]["c"] += money(r.get("credit_amount")) or money(r.get("credit"))
        by_vs[vid]["d"] += money(r.get("debit_amount")) or money(r.get("debit"))
        if len(by_vs[vid]["samples"]) < 8:
            by_vs[vid]["samples"].append(
                f"{day(r.get('entry_date'))}|c{money(r.get('credit_amount')) or money(r.get('credit'))}|d{money(r.get('debit_amount')) or money(r.get('debit'))}|{r.get('id')}"
            )
    print("\n=== VENDOR SOFT-DELETED BY PERSON ===")
    for vid, rec in sorted(by_vs.items(), key=lambda x: vendors.get(x[0], x[0] or "")):
        print(vendors.get(vid, vid), "n=", rec["n"], "work=", round(rec["c"], 2), "paid=", round(rec["d"], 2))
        for s in rec["samples"]:
            print(" ", s)

    print("\n=== VENDOR AMOUNT MISMATCH SAME ID (sample 30) ===")
    for r, live, oc, od, lc, ld in amount_mismatch[:30]:
        print(
            vendors.get(r.get("vendor_id"), r.get("vendor_id")),
            day(r.get("entry_date")),
            f"off c{oc}/d{od} live c{lc}/d{ld}",
            r.get("id"),
            (r.get("vehicle_no") or "")[:20],
        )
finally:
    db.close()
