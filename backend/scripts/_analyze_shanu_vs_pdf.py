"""Analyze SHANU live vs PDF month totals; list May payments, July debs, extra credits."""
from sqlalchemy import text
from app.db.session import SessionLocal

SHANU = "d6ffb705-755a-4fbb-8ef7-104ff37b565d"


def num(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def day(v):
    return str(v or "")[:10]


db = SessionLocal()
try:
    vendor = db.execute(
        text("SELECT opening_balance, current_balance, name FROM crm_vendors WHERE id=:id"),
        {"id": SHANU},
    ).mappings().first()
    print("VENDOR", dict(vendor))

    pre = db.execute(
        text(
            """
            SELECT LEFT(CAST(entry_date AS CHAR),10) d,
                   COALESCE(debit_amount,0) da, COALESCE(credit_amount,0) ca,
                   COALESCE(debit,0) d2, COALESCE(credit,0) c2,
                   work, particulars, reference_type, entry_type, id, vehicle_no
            FROM crm_vendor_ledger_entries
            WHERE vendor_id=:id AND deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR),10) < '2026-05-01'
            ORDER BY d, id
            """
        ),
        {"id": SHANU},
    ).mappings().all()
    pre_c = pre_d = 0.0
    print("PRE_MAY", len(pre))
    for r in pre:
        debit = num(r["da"]) or num(r["d2"])
        credit = num(r["ca"]) or num(r["c2"])
        pre_d += debit
        pre_c += credit
        print(f"  {r['d']}|{r['vehicle_no']}|Dr{debit:.2f}|Cr{credit:.2f}|{r['entry_type']}|{(r['work'] or r['particulars'] or '')[:60]}|{r['id']}")
    print(f"PRE_MAY_SUM credit={pre_c:.2f} debit={pre_d:.2f} net={pre_c-pre_d:.2f}")
    print(f"FIELD_OPENING+PRE = {num(vendor['opening_balance'])+pre_c-pre_d:.2f} (PDF May opening 90650)")

    print("\n=== MAY PAYMENTS (debit>0) ===")
    may = db.execute(
        text(
            """
            SELECT id, LEFT(CAST(entry_date AS CHAR),10) d, vehicle_no,
                   COALESCE(debit_amount,0) da, COALESCE(credit_amount,0) ca,
                   COALESCE(debit,0) d2, COALESCE(credit,0) c2,
                   work, particulars, reference_type, reference_id, entry_type, payment_mode
            FROM crm_vendor_ledger_entries
            WHERE vendor_id=:id AND deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN '2026-05-01' AND '2026-05-31'
            ORDER BY d, id
            """
        ),
        {"id": SHANU},
    ).mappings().all()
    for r in may:
        debit = num(r["da"]) or num(r["d2"])
        credit = num(r["ca"]) or num(r["c2"])
        if debit > 0:
            print(f"PAY {r['d']}|Dr{debit:.2f}|{r['reference_type']}|{r['entry_type']}|{r['reference_id']}|{(r['particulars'] or r['work'] or '')[:50]}|{r['id']}")
        elif credit > 50000 or (r["entry_type"] or "") == "manual":
            print(f"ADJ {r['d']}|Cr{credit:.2f}|{r['entry_type']}|{(r['particulars'] or r['work'] or '')[:50]}|{r['id']}")

    print("\n=== JULY DEBITS >= 20000 ===")
    jul = db.execute(
        text(
            """
            SELECT id, LEFT(CAST(entry_date AS CHAR),10) d,
                   COALESCE(debit_amount,0) da, COALESCE(debit,0) d2,
                   work, particulars, reference_type, reference_id, entry_type
            FROM crm_vendor_ledger_entries
            WHERE vendor_id=:id AND deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN '2026-07-01' AND '2026-07-31'
            ORDER BY d, id
            """
        ),
        {"id": SHANU},
    ).mappings().all()
    for r in jul:
        debit = num(r["da"]) or num(r["d2"])
        if debit >= 20000:
            print(f"JUL {r['d']}|Dr{debit:.2f}|{r['reference_type']}|{r['entry_type']}|{r['reference_id']}|{(r['particulars'] or r['work'] or '')[:70]}|{r['id']}")

    print("\n=== JUNE CREDITS vs PDF extras (show all credits) ===")
    jun = db.execute(
        text(
            """
            SELECT id, LEFT(CAST(entry_date AS CHAR),10) d, vehicle_no,
                   COALESCE(credit_amount,0) ca, COALESCE(credit,0) c2,
                   COALESCE(debit_amount,0) da, COALESCE(debit,0) d2,
                   work, particulars, reference_type, entry_type
            FROM crm_vendor_ledger_entries
            WHERE vendor_id=:id AND deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN '2026-06-01' AND '2026-06-30'
            ORDER BY d, id
            """
        ),
        {"id": SHANU},
    ).mappings().all()
    for r in jun:
        debit = num(r["da"]) or num(r["d2"])
        credit = num(r["ca"]) or num(r["c2"])
        flag = "DR" if debit else "CR"
        amt = debit or credit
        print(f"{flag} {r['d']}|{(r['vehicle_no'] or '-'):20}|{amt:.2f}|{r['reference_type']}|{r['entry_type']}|{(r['work'] or r['particulars'] or '')[:40]}|{r['id'][:12]}")
finally:
    db.close()
