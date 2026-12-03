"""Reconcile SHANU & SHARUKH May-Jul ledger to printed PDF hisaab.

Printed PDFs (May/June/July generated 13/08/2026; Aug 08/09; Sep 07/11):
  May  work 155800 paid 175000 close 71450 (opening 90650)
  Jun  work 102400 paid 130483 close 43367
  Jul  work 173400 paid 166000 close 52867 (printed opening 45467)
  Aug  work 119200 paid 114500 close 57567.50  — live totals already match
  Sep  work 205200 paid 111000 close 150267.50 — live totals already match

Live problems this script fixes:
  1. May payments doubled (vle_* + UUID, same voucher reference_id)
  2. Manual credit 102637.50 "hisaab milane k liye chdaye"
  3. July debit 274209 HISAB BARABAR (exactly July paid extra)
  4. Job-sheet UUID % amount sitting next to compound-id PDF amount
  5. GE 2478 3900 -> PDF 3500
  6. June GD 5518 1000 not on June PDF

Usage (API container):
  python /tmp/_repair_shanu_from_pdf.py           # dry-run
  python /tmp/_repair_shanu_from_pdf.py apply     # write
"""
from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timedelta, date as date_cls
from collections import defaultdict

from sqlalchemy import text

from app.db.session import SessionLocal

SHANU = "d6ffb705-755a-4fbb-8ef7-104ff37b565d"
APPLY = "apply" in sys.argv
NOW = datetime.utcnow()

# date, veh_key, credit
PDF_WORK = [
    # May
    ("2026-05-01", "5684", 3500), ("2026-05-01", "7001", 2500), ("2026-05-01", "7876", 8000),
    ("2026-05-02", "0130", 900),
    ("2026-05-05", "5604", 1500),
    ("2026-05-06", "2503", 4000), ("2026-05-06", "0171", 600),
    ("2026-05-07", "5828", 4500), ("2026-05-07", "4831", 2000), ("2026-05-07", "7746", 800),
    ("2026-05-07", "0983", 1200), ("2026-05-07", "6181", 2000),
    ("2026-05-08", "5655", 1000), ("2026-05-08", "NAYIGAADI", 9500),
    ("2026-05-08", "4235", 10500), ("2026-05-08", "7441", 3000),
    ("2026-05-09", "8541", 2000),
    ("2026-05-11", "9259", 32000), ("2026-05-11", "NEWVEHICLEAPR5", 8500),
    ("2026-05-12", "8029", 2500), ("2026-05-12", "0046", 8500),
    ("2026-05-13", "0120", 2500),
    ("2026-05-14", "1256", 2000),
    ("2026-05-15", "3142", 6500),
    ("2026-05-16", "0001", 800), ("2026-05-16", "0115", 10500),
    ("2026-05-19", "1555", 2500), ("2026-05-19", "8099", 2000), ("2026-05-19", "6051", 1500),
    ("2026-05-20", "2396", 1500),
    ("2026-05-22", "2747", 9000),
    ("2026-05-25", "1818", 2000), ("2026-05-25", "9862", 800),
    ("2026-05-26", "5199", 2200), ("2026-05-26", "6975", 3000),
    # June
    ("2026-06-01", "2478", 3500), ("2026-06-01", "9349", 1500),
    ("2026-06-02", "5239", 800), ("2026-06-02", "8020", 4000), ("2026-06-02", "1502", 3000),
    ("2026-06-03", "5799", 500), ("2026-06-03", "9577", 4000),
    ("2026-06-05", "2070", 500), ("2026-06-05", "NEWVEHICLE", 4500),
    ("2026-06-10", "NEWVEHICLE", 800), ("2026-06-10", "1530", 5500),
    ("2026-06-11", "7441", 800), ("2026-06-11", "0130", 4000),
    ("2026-06-11", "5199", 400), ("2026-06-11", "3423", 1000),
    ("2026-06-18", "7003", 8000), ("2026-06-18", "5838", 400), ("2026-06-18", "3409", 3000),
    ("2026-06-19", "0130", 600),
    ("2026-06-22", "7441", 200),
    ("2026-06-23", "4649", 2000), ("2026-06-23", "5838", 400),
    ("2026-06-24", "5399", 16000), ("2026-06-24", "6013", 8000), ("2026-06-24", "9031", 8000),
    ("2026-06-27", "7412", 9500),
    ("2026-06-29", "6784", 5000),
    ("2026-06-30", "0921", 5000), ("2026-06-30", "5775", 1500),
    # July
    ("2026-07-01", "2925", 8000),
    ("2026-07-02", "9091", 6000), ("2026-07-02", "4754", 5000), ("2026-07-02", "7134", 5500),
    ("2026-07-03", "6784", 8000),
    ("2026-07-04", "5492", 1100),
    ("2026-07-06", "2512", 9500), ("2026-07-06", "9917", 1200),
    ("2026-07-07", "3512", 5000), ("2026-07-07", "0130", 2000),
    ("2026-07-08", "1318", 7000), ("2026-07-08", "9756", 2500), ("2026-07-08", "4226", 3500),
    ("2026-07-10", "7412", 1500),
    ("2026-07-11", "0383", 4000),
    ("2026-07-13", "407", 14000), ("2026-07-13", "7473", 19000),
    ("2026-07-14", "2127", 6000), ("2026-07-14", "5219", 1800),
    ("2026-07-15", "7037", 2500), ("2026-07-15", "9228", 2500), ("2026-07-15", "5399", 1500),
    ("2026-07-17", "1256", 900),
    ("2026-07-18", "4767", 2000),
    ("2026-07-20", "NEWVEHICLE", 9500), ("2026-07-20", "0663", 4800),
    ("2026-07-20", "9788", 9000), ("2026-07-20", "1091", 1000),
    ("2026-07-20", "7003", 800), ("2026-07-20", "1191", 800),
    ("2026-07-21", "7003", 800),
    ("2026-07-22", "NEWVEHICLE", 9000), ("2026-07-22", "1256", 2000), ("2026-07-22", "9818", 1200),
    ("2026-07-25", "1245", 1500),
    ("2026-07-27", "1629", 7000),
    ("2026-07-29", "5838", 500), ("2026-07-29", "3265", 1500),
    ("2026-07-30", "5814", 1500),
    ("2026-07-31", "1597", 2500),
]

PDF_PAY = {
    ("2026-05-02", 30000), ("2026-05-09", 30000), ("2026-05-12", 10000),
    ("2026-05-16", 25000), ("2026-05-19", 5000), ("2026-05-23", 25000),
    ("2026-05-26", 50000),
}


def num(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def day(v):
    return str(v or "")[:10]


def veh_key(raw: str) -> str:
    tokens = re.findall(r"[A-Za-z0-9]+", str(raw or "").upper())
    num_tokens = [t for t in tokens if t.isdigit() and len(t) >= 3]
    if num_tokens:
        return num_tokens[-1][-4:]
    s = "".join(tokens)
    if not s:
        return ""
    digits = re.findall(r"\d{4,}", s)
    if digits:
        return digits[-1][-4:]
    return s[:20]


def debit_of(r):
    return num(r.get("debit_amount")) or num(r.get("debit"))


def credit_of(r):
    return num(r.get("credit_amount")) or num(r.get("credit"))


def is_compound(rid: str) -> bool:
    return str(rid).startswith(SHANU + "_")


db = SessionLocal()
actions = []
backup = []


def load_rows(start, end):
    return [
        dict(r)
        for r in db.execute(
            text(
                """
                SELECT id, vendor_id, entry_date, vehicle_no, work, particulars,
                       debit_amount, credit_amount, debit, credit,
                       reference_type, reference_id, entry_type, payment_mode,
                       created_at, updated_at
                FROM crm_vendor_ledger_entries
                WHERE vendor_id=:id AND deleted_at IS NULL
                  AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
                ORDER BY LEFT(CAST(entry_date AS CHAR),10), id
                """
            ),
            {"id": SHANU, "a": start, "b": end},
        ).mappings().all()
    ]


def soft_delete(row, reason):
    actions.append({"op": "delete", "id": row["id"], "reason": reason,
                    "date": day(row["entry_date"]), "veh": row.get("vehicle_no"),
                    "dr": debit_of(row), "cr": credit_of(row)})
    backup.append({"action": "delete", "row": {k: str(v) if v is not None else None for k, v in row.items()}})
    if APPLY:
        db.execute(
            text(
                """
                UPDATE crm_vendor_ledger_entries
                SET deleted_at=:now, updated_at=:now, status='deleted'
                WHERE id=:id
                """
            ),
            {"now": NOW, "id": row["id"]},
        )


def update_amt(row, credit=None, debit=None, new_date=None, reason=""):
    actions.append({"op": "update", "id": row["id"], "reason": reason,
                    "date": day(row["entry_date"]), "new_date": new_date,
                    "old_cr": credit_of(row), "new_cr": credit,
                    "old_dr": debit_of(row), "new_dr": debit})
    backup.append({"action": "update", "row": {k: str(v) if v is not None else None for k, v in row.items()}})
    if APPLY:
        sets = ["updated_at=:now"]
        params = {"now": NOW, "id": row["id"]}
        if credit is not None:
            sets += ["credit_amount=:c", "credit=:c"]
            params["c"] = credit
        if debit is not None:
            sets += ["debit_amount=:d", "debit=:d"]
            params["d"] = debit
        if new_date:
            sets.append("entry_date=:ed")
            params["ed"] = new_date
        db.execute(text(f"UPDATE crm_vendor_ledger_entries SET {', '.join(sets)} WHERE id=:id"), params)


try:
    may_jul = load_rows("2026-05-01", "2026-07-31")

    # 1) explicit junk
    for row in may_jul:
        textp = str(row.get("particulars") or row.get("work") or "").lower()
        if "hisaab milane" in textp or "hisaab milane" in textp:
            soft_delete(row, "manual hisaab-milane fudge")
        elif abs(debit_of(row) - 274209) < 0.5 or "hisab barabar" in textp:
            soft_delete(row, "July HISAB BARABAR 274209")
            vid = row.get("reference_id")
            if vid and APPLY:
                db.execute(
                    text(
                        """
                        UPDATE crm_vouchers
                        SET deleted_at=:now, updated_at=:now
                        WHERE id=:id AND deleted_at IS NULL
                        """
                    ),
                    {"now": NOW, "id": vid},
                )
                actions.append({"op": "delete_voucher", "id": vid, "reason": "HISAB BARABAR"})

    deleted_ids = {a["id"] for a in actions if a["op"] == "delete"}

    # 2) May payment twins sharing voucher reference_id
    pay_by_ref = defaultdict(list)
    for row in may_jul:
        if row["id"] in deleted_ids:
            continue
        if debit_of(row) <= 0:
            continue
        if day(row["entry_date"])[:7] != "2026-05":
            continue
        ref = str(row.get("reference_id") or "")
        if ref:
            pay_by_ref[ref].append(row)
    for ref, group in pay_by_ref.items():
        if len(group) < 2:
            continue
        scored = []
        for row in group:
            d = day(row["entry_date"])
            amt = round(debit_of(row))
            pdf_hit = 1 if (d, amt) in PDF_PAY else 0
            uuidish = 1 if not str(row["id"]).startswith("vle_") else 0
            scored.append((pdf_hit, uuidish, row))
        scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
        keep = scored[0][2]
        for _, _, row in scored[1:]:
            soft_delete(row, f"May payment twin of {keep['id']} voucher {ref}")
            deleted_ids.add(row["id"])

    # 3) Work twins + amount alignment May-Jul
    pdf_map = defaultdict(list)
    for d, vk, amt in PDF_WORK:
        pdf_map[(d, vk)].append(amt)

    live_work = [
        r for r in may_jul
        if r["id"] not in deleted_ids and credit_of(r) > 0 and debit_of(r) == 0
    ]
    groups = defaultdict(list)
    for row in live_work:
        groups[(day(row["entry_date"]), veh_key(row.get("vehicle_no")))].append(row)

    used_pdf = set()
    for (d, vk), rows in groups.items():
        pdf_amts = list(pdf_map.get((d, vk), []))
        # allow ±1 day for NEW VEHICLE / date-shift rows
        if not pdf_amts:
            try:
                dt = date_cls.fromisoformat(d)
            except ValueError:
                dt = None
            if dt:
                for delta in (1, -1):
                    alt = (dt + timedelta(days=delta)).isoformat()
                    if pdf_map.get((alt, vk)):
                        pdf_amts = list(pdf_map[(alt, vk)])
                        d = alt
                        break
        if not pdf_amts:
            # leftover extra (e.g. June 5518)
            if d.startswith("2026-05") or d.startswith("2026-06") or d.startswith("2026-07"):
                for row in rows:
                    soft_delete(row, f"no PDF work match {d} {vk}")
                    deleted_ids.add(row["id"])
            continue
        remaining = list(rows)
        remaining.sort(key=lambda r: (0 if is_compound(r["id"]) else 1, abs(credit_of(r))))
        for amt in pdf_amts:
            if not remaining:
                actions.append({"op": "missing", "date": d, "veh": vk, "cr": amt})
                continue
            remaining.sort(key=lambda r: (abs(credit_of(r) - amt), 0 if is_compound(r["id"]) else 1))
            pick = remaining.pop(0)
            used_pdf.add((d, vk, amt))
            if abs(credit_of(pick) - amt) > 0.05:
                update_amt(pick, credit=amt, reason=f"PDF amount {vk} {d}")
        for extra in remaining:
            soft_delete(extra, f"work twin extra {d} {vk}")
            deleted_ids.add(extra["id"])

    if APPLY:
        # refresh current_balance from all live rows
        tot = db.execute(
            text(
                """
                SELECT
                  COALESCE(SUM(COALESCE(credit_amount, credit, 0)),0) c,
                  COALESCE(SUM(COALESCE(debit_amount, debit, 0)),0) d
                FROM crm_vendor_ledger_entries
                WHERE vendor_id=:id AND deleted_at IS NULL
                  AND LOWER(COALESCE(particulars,'')) <> 'opening balance'
                  AND LOWER(COALESCE(reference_type,'')) <> 'opening'
                """
            ),
            {"id": SHANU},
        ).mappings().first()
        opening = db.execute(
            text("SELECT opening_balance FROM crm_vendors WHERE id=:id"),
            {"id": SHANU},
        ).scalar()
        new_bal = float(opening or 0) + float(tot["c"] or 0) - float(tot["d"] or 0)
        db.execute(
            text("UPDATE crm_vendors SET current_balance=:b, updated_at=:now WHERE id=:id"),
            {"b": new_bal, "now": NOW, "id": SHANU},
        )
        actions.append({"op": "balance", "opening": float(opening or 0), "credit": float(tot["c"]), "debit": float(tot["d"]), "current": new_bal})
        db.commit()
        path = "/tmp/_backup_shanu_pdf_repair_2026-11-16.json"
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"when": NOW.isoformat(), "backup": backup, "actions": actions}, f, ensure_ascii=False, indent=2)
        print("BACKUP", path)
    else:
        db.rollback()
        print("DRY_RUN")

    print("ACTIONS", len(actions))
    by_op = defaultdict(int)
    for a in actions:
        by_op[a["op"]] += 1
    print("BY_OP", dict(by_op))
    for a in actions:
        print(a)

    # after-state month sums from DB (apply) or simulated
    print("\nMONTH_SUMS_LIVE")
    rows = db.execute(
        text(
            """
            SELECT LEFT(CAST(entry_date AS CHAR),10) d,
                   COALESCE(debit_amount, debit, 0) dr,
                   COALESCE(credit_amount, credit, 0) cr
            FROM crm_vendor_ledger_entries
            WHERE vendor_id=:id AND deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN '2026-05-01' AND '2026-09-30'
            """
        ),
        {"id": SHANU},
    ).mappings().all()
    skip = deleted_ids if not APPLY else set()
    month = defaultdict(lambda: {"n": 0, "c": 0.0, "d": 0.0})
    # can't skip by id here easily on live query after apply; query already excludes deleted
    for r in rows:
        m = str(r["d"])[:7]
        month[m]["n"] += 1
        month[m]["c"] += float(r["cr"] or 0)
        month[m]["d"] += float(r["dr"] or 0)
    pdf_expect = {
        "2026-05": (155800, 175000),
        "2026-06": (102400, 130483),
        "2026-07": (173400, 166000),
        "2026-08": (119200, 114500),
        "2026-09": (205200, 111000),
    }
    for m in sorted(month):
        rec = month[m]
        exp = pdf_expect.get(m)
        extra = ""
        if exp:
            extra = f" PDF work={exp[0]:.0f} paid={exp[1]:.0f} dWork={rec['c']-exp[0]:.2f} dPaid={rec['d']-exp[1]:.2f}"
        print(f"{m} n={rec['n']} work={rec['c']:.2f} paid={rec['d']:.2f}{extra}")
finally:
    db.close()
