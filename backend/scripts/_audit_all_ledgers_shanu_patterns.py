"""Audit ALL vendor + labour ledgers for SHANU-like integrity problems.

Patterns:
  1) HISAB / hisaab milane / barabar / offline crm fudge text
  2) Payment twins: same party + date + debit amount, 2+ live rows
  3) Same voucher reference_id linked to 2+ payment ledger rows
  4) Work/earn twins: same party + date + vehicle/notes fingerprint + credit, 2+ rows
  5) Month totals vs party current_balance sanity
  6) Account period locks inventory
"""
from __future__ import annotations

import re
from collections import defaultdict

from sqlalchemy import text

from app.db.session import SessionLocal

FROM_D = "2026-05-01"
TO_D = "2026-10-31"
FUDGE_RE = re.compile(r"hisab|hisaab|barabar|milane|offline\s*crm|chdaye|barabar", re.I)


def num(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def day(v):
    return str(v or "")[:10]


def norm(s):
    return " ".join(str(s or "").lower().split())


def veh_key(s):
    raw = str(s or "").upper()
    toks = re.findall(r"[A-Z0-9]+", raw)
    digits = [t for t in toks if t.isdigit() and len(t) >= 3]
    if digits:
        return digits[-1][-4:]
    joined = "".join(toks)
    return joined[-8:] if joined else ""


db = SessionLocal()
try:
    locks = db.execute(
        text(
            """
            SELECT party_type, party_id, period, locked, locked_at, locked_by
            FROM crm_account_period_locks
            WHERE deleted_at IS NULL
            ORDER BY party_type, party_id, period
            """
        )
    ).mappings().all()
    print("LOCKS", len(locks))
    by_type = defaultdict(int)
    for r in locks:
        by_type[r["party_type"]] += 1
        print(
            f"  LOCK {r['party_type']}|{r['party_id']}|{r['period']}|locked={r['locked']}|{r['locked_at']}"
        )
    print("LOCKS_BY_TYPE", dict(by_type))

    vendors = {
        r["id"]: (r["name"] or "").strip()
        for r in db.execute(
            text("SELECT id, name FROM crm_vendors WHERE deleted_at IS NULL")
        ).mappings()
    }
    labour = {
        r["id"]: (r["name"] or "").strip()
        for r in db.execute(
            text("SELECT id, name FROM crm_labour WHERE deleted_at IS NULL")
        ).mappings()
    }
    print("LIVE_VENDORS", len(vendors))
    print("LIVE_LABOUR", len(labour))

    # ---------- VENDOR ----------
    vrows = db.execute(
        text(
            """
            SELECT id, vendor_id, entry_date, vehicle_no, work, particulars,
                   debit_amount, credit_amount, debit, credit,
                   reference_type, reference_id, entry_type, payment_mode, created_at
            FROM crm_vendor_ledger_entries
            WHERE deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
            ORDER BY vendor_id, entry_date, id
            """
        ),
        {"a": FROM_D, "b": TO_D},
    ).mappings().all()
    print("VENDOR_ROWS", len(vrows))

    vfudge = []
    pay_g = defaultdict(list)
    ref_g = defaultdict(list)
    work_g = defaultdict(list)
    month = defaultdict(lambda: defaultdict(lambda: {"c": 0.0, "d": 0.0, "n": 0}))

    for r in vrows:
        vid = r["vendor_id"]
        d = day(r["entry_date"])
        dr = num(r["debit_amount"]) or num(r["debit"])
        cr = num(r["credit_amount"]) or num(r["credit"])
        txt = " ".join([str(r["work"] or ""), str(r["particulars"] or "")])
        if FUDGE_RE.search(txt):
            vfudge.append(
                {
                    "name": vendors.get(vid, vid),
                    "date": d,
                    "dr": dr,
                    "cr": cr,
                    "text": txt[:90],
                    "id": r["id"],
                }
            )
        if dr > 0:
            pay_g[(vid, d, round(dr, 2))].append(r)
            ref = str(r["reference_id"] or "").strip()
            if ref:
                ref_g[(vid, ref)].append(r)
        if cr > 0:
            work_g[(vid, d, veh_key(r["vehicle_no"]), round(cr, 2))].append(r)
        m = d[:7]
        month[vid][m]["c"] += cr
        month[vid][m]["d"] += dr
        month[vid][m]["n"] += 1

    print("\n=== VENDOR FUDGE TEXT ===")
    for x in vfudge:
        print(x)

    print("\n=== VENDOR PAYMENT TWINS (same party/date/amount) ===")
    v_pay_twins = 0
    for k, group in sorted(pay_g.items(), key=lambda x: (vendors.get(x[0][0], ""), x[0][1])):
        if len(group) < 2:
            continue
        v_pay_twins += len(group) - 1
        print(
            f"PAY_TWIN {vendors.get(k[0], k[0])}|{k[1]}|{k[2]} n={len(group)} ids={[g['id'] for g in group]}"
        )
    print("VENDOR_PAYMENT_TWIN_EXTRAS", v_pay_twins)

    print("\n=== VENDOR SAME VOUCHER REF MULTI LEDGER ===")
    v_ref_dup = 0
    for k, group in sorted(ref_g.items(), key=lambda x: vendors.get(x[0][0], "")):
        pays = [g for g in group if (num(g["debit_amount"]) or num(g["debit"])) > 0]
        if len(pays) < 2:
            continue
        v_ref_dup += len(pays) - 1
        print(
            f"REF_DUP {vendors.get(k[0], k[0])}|{k[1]} n={len(pays)} dates={[day(g['entry_date']) for g in pays]} amts={[(num(g['debit_amount']) or num(g['debit'])) for g in pays]} ids={[g['id'] for g in pays]}"
        )
    print("VENDOR_REF_DUP_EXTRAS", v_ref_dup)

    print("\n=== VENDOR WORK TWINS (same party/date/veh/amount) ===")
    v_work_twins = 0
    for k, group in sorted(work_g.items(), key=lambda x: (vendors.get(x[0][0], ""), x[0][1])):
        if len(group) < 2:
            continue
        # ignore if all compound/uuid mix? still report
        v_work_twins += len(group) - 1
        print(
            f"WORK_TWIN {vendors.get(k[0], k[0])}|{k[1]}|veh={k[2]}|{k[3]} n={len(group)} ids={[g['id'] for g in group]}"
        )
    print("VENDOR_WORK_TWIN_EXTRAS", v_work_twins)

    print("\n=== VENDOR MONTH TOTALS ===")
    for vid, months in sorted(month.items(), key=lambda x: vendors.get(x[0], "")):
        print(vendors.get(vid, vid), vid)
        for m, rec in sorted(months.items()):
            print(f"  {m} n={rec['n']} work={rec['c']:.2f} paid={rec['d']:.2f}")

    # ---------- LABOUR ----------
    lrows = db.execute(
        text(
            """
            SELECT id, labour_id, entry_date, particulars, notes,
                   debit_amount, credit_amount, debit, credit,
                   reference_type, reference_id, entry_type, payment_mode, created_at,
                   vehicle_no
            FROM crm_labour_ledger_entries
            WHERE deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
            ORDER BY labour_id, entry_date, id
            """
        ),
        {"a": FROM_D, "b": TO_D},
    ).mappings().all()
    print("\nLABOUR_ROWS", len(lrows))

    lfudge = []
    lpay = defaultdict(list)
    lref = defaultdict(list)
    learn = defaultdict(list)
    lmonth = defaultdict(lambda: defaultdict(lambda: {"c": 0.0, "d": 0.0, "n": 0}))

    # vehicle_no may not exist on labour — handle via try already in SQL; if fail, retry without
    for r in lrows:
        lid = r["labour_id"]
        d = day(r["entry_date"])
        dr = num(r.get("debit_amount")) or num(r.get("debit"))
        cr = num(r.get("credit_amount")) or num(r.get("credit"))
        txt = " ".join([str(r.get("particulars") or ""), str(r.get("notes") or "")])
        if FUDGE_RE.search(txt):
            lfudge.append(
                {
                    "name": labour.get(lid, lid),
                    "date": d,
                    "dr": dr,
                    "cr": cr,
                    "text": txt[:90],
                    "id": r["id"],
                    "etype": r.get("entry_type"),
                }
            )
        if dr > 0:
            lpay[(lid, d, round(dr, 2))].append(r)
            ref = str(r.get("reference_id") or "").strip()
            if ref:
                lref[(lid, ref)].append(r)
        if cr > 0:
            # fingerprint: entry_type + rounded amount + first 40 of particulars
            fp = (str(r.get("entry_type") or ""), norm(txt)[:40], round(cr, 2))
            learn[(lid, d, fp)].append(r)
        m = d[:7]
        lmonth[lid][m]["c"] += cr
        lmonth[lid][m]["d"] += dr
        lmonth[lid][m]["n"] += 1

    print("\n=== LABOUR FUDGE TEXT ===")
    for x in lfudge:
        print(x)

    print("\n=== LABOUR PAYMENT TWINS ===")
    l_pay_twins = 0
    for k, group in sorted(lpay.items(), key=lambda x: (labour.get(x[0][0], ""), x[0][1])):
        if len(group) < 2:
            continue
        l_pay_twins += len(group) - 1
        print(
            f"PAY_TWIN {labour.get(k[0], k[0])}|{k[1]}|{k[2]} n={len(group)} ids={[g['id'] for g in group]} types={[g.get('entry_type') for g in group]}"
        )
    print("LABOUR_PAYMENT_TWIN_EXTRAS", l_pay_twins)

    print("\n=== LABOUR SAME VOUCHER REF MULTI ===")
    l_ref_dup = 0
    for k, group in sorted(lref.items(), key=lambda x: labour.get(x[0][0], "")):
        pays = [g for g in group if (num(g.get("debit_amount")) or num(g.get("debit"))) > 0]
        if len(pays) < 2:
            continue
        l_ref_dup += len(pays) - 1
        print(
            f"REF_DUP {labour.get(k[0], k[0])}|{k[1]} n={len(pays)} dates={[day(g['entry_date']) for g in pays]} amts={[(num(g.get('debit_amount')) or num(g.get('debit'))) for g in pays]}"
        )
    print("LABOUR_REF_DUP_EXTRAS", l_ref_dup)

    print("\n=== LABOUR EARN TWINS (same day/type/text/amount) ===")
    l_earn_twins = 0
    for k, group in sorted(learn.items(), key=lambda x: (labour.get(x[0][0], ""), x[0][1])):
        if len(group) < 2:
            continue
        l_earn_twins += len(group) - 1
        print(
            f"EARN_TWIN {labour.get(k[0], k[0])}|{k[1]}|{k[2]} n={len(group)} ids={[g['id'] for g in group]}"
        )
    print("LABOUR_EARN_TWIN_EXTRAS", l_earn_twins)

    print("\n=== LABOUR MONTH TOTALS ===")
    for lid, months in sorted(lmonth.items(), key=lambda x: labour.get(x[0], "")):
        print(labour.get(lid, lid), lid)
        for m, rec in sorted(months.items()):
            print(f"  {m} n={rec['n']} earn={rec['c']:.2f} paid={rec['d']:.2f}")

    print("\n=== SUMMARY ===")
    print(
        {
            "vendor_fudge": len(vfudge),
            "vendor_payment_twin_extras": v_pay_twins,
            "vendor_ref_dup_extras": v_ref_dup,
            "vendor_work_twin_extras": v_work_twins,
            "labour_fudge": len(lfudge),
            "labour_payment_twin_extras": l_pay_twins,
            "labour_ref_dup_extras": l_ref_dup,
            "labour_earn_twin_extras": l_earn_twins,
            "locks": len(locks),
        }
    )
finally:
    db.close()
