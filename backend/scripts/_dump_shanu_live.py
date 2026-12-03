"""Dump live SHANU & SHARUKH vendor ledger May-Oct 2026 from API container."""
from datetime import datetime

from sqlalchemy import text

from app.db.session import SessionLocal

SHANU = "d6ffb705-755a-4fbb-8ef7-104ff37b565d"


def num(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def day(v):
    if v is None:
        return ""
    s = str(v)
    return s[:10]


db = SessionLocal()
try:
    vendor = db.execute(
        text("SELECT id, name, opening_balance, current_balance FROM crm_vendors WHERE id=:id"),
        {"id": SHANU},
    ).mappings().first()
    print("VENDOR", dict(vendor) if vendor else None)

    rows = db.execute(
        text(
            """
            SELECT id, entry_date, vehicle_no, wheeler, owner_name, work, particulars,
                   debit_amount, credit_amount, debit, credit,
                   reference_type, reference_id, entry_type, payment_mode, deleted_at
            FROM crm_vendor_ledger_entries
            WHERE vendor_id = :id
              AND deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR), 10) BETWEEN '2026-05-01' AND '2026-10-31'
            ORDER BY LEFT(CAST(entry_date AS CHAR), 10), created_at, id
            """
        ),
        {"id": SHANU},
    ).mappings().all()
    print("ROWS", len(rows))
    by_month = {}
    for r in rows:
        d = day(r["entry_date"])
        m = d[:7]
        debit = num(r["debit_amount"]) or num(r["debit"])
        credit = num(r["credit_amount"]) or num(r["credit"])
        rec = by_month.setdefault(m, {"n": 0, "credit": 0.0, "debit": 0.0})
        rec["n"] += 1
        rec["credit"] += credit
        rec["debit"] += debit
        veh = (r["vehicle_no"] or "").replace("\n", " ").strip()
        work = (r["work"] or r["particulars"] or "").replace("\n", " ").strip()[:80]
        print(
            f"{d}|{veh}|{debit:.2f}|{credit:.2f}|{(r['reference_type'] or '')}|{(r['entry_type'] or '')}|{work}|{r['id']}"
        )
    print("MONTH_SUMS")
    for m, rec in sorted(by_month.items()):
        print(f"{m} n={rec['n']} work/credit={rec['credit']:.2f} paid/debit={rec['debit']:.2f} net={rec['credit']-rec['debit']:.2f}")
finally:
    db.close()
