"""Post-repair SHANU & SHARUKH vs printed PDF hisaab."""
from collections import defaultdict
from sqlalchemy import text
from app.db.session import SessionLocal

SHANU = "d6ffb705-755a-4fbb-8ef7-104ff37b565d"
PDF = {
    "2026-05": {"open": 90650.0, "work": 155800.0, "paid": 175000.0, "close": 71450.0},
    "2026-06": {"open": 71450.0, "work": 102400.0, "paid": 130483.0, "close": 43367.0},
    "2026-07": {"open": 45467.0, "work": 173400.0, "paid": 166000.0, "close": 52867.0},
    "2026-08": {"open": 52867.50, "work": 119200.0, "paid": 114500.0, "close": 57567.50},
    "2026-09": {"open": 56067.50, "work": 205200.0, "paid": 111000.0, "close": 150267.50},
}


def num(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


db = SessionLocal()
try:
    vendor = db.execute(
        text("SELECT id, name, opening_balance, current_balance FROM crm_vendors WHERE id=:id"),
        {"id": SHANU},
    ).mappings().first()
    print("VENDOR", dict(vendor))

    gone = db.execute(
        text(
            """
            SELECT id, deleted_at, status, particulars, debit_amount, credit_amount
            FROM crm_vendor_ledger_entries
            WHERE id IN ('39b30f26-280e-431a-8c55-e4422dd56741','vle_437d5c3bf2b9')
            """
        )
    ).mappings().all()
    print("SOFT_DELETED_LEDGER")
    for r in gone:
        print(dict(r))

    vch = db.execute(
        text("SELECT id, deleted_at FROM crm_vouchers WHERE id='v_1787298348800'")
    ).mappings().first()
    print("HISAB_VOUCHER", dict(vch) if vch else None)

    rows = db.execute(
        text(
            """
            SELECT id, LEFT(CAST(entry_date AS CHAR),10) d,
                   COALESCE(debit_amount, debit, 0) dr,
                   COALESCE(credit_amount, credit, 0) cr,
                   particulars, work, reference_type, entry_type
            FROM crm_vendor_ledger_entries
            WHERE vendor_id=:id AND deleted_at IS NULL
            ORDER BY d, id
            """
        ),
        {"id": SHANU},
    ).mappings().all()

    pre_c = pre_d = 0.0
    month = defaultdict(lambda: {"n": 0, "c": 0.0, "d": 0.0})
    tot_c = tot_d = 0.0
    for r in rows:
        d = str(r["d"] or "")[:10]
        cr = num(r["cr"])
        dr = num(r["dr"])
        part = (r["particulars"] or r["work"] or "").lower()
        rtype = (r["reference_type"] or "").lower()
        skip_bal = part == "opening balance" or rtype == "opening"
        if not skip_bal:
            tot_c += cr
            tot_d += dr
        if d < "2026-05-01":
            pre_c += cr
            pre_d += dr
            continue
        m = d[:7]
        month[m]["n"] += 1
        month[m]["c"] += cr
        month[m]["d"] += dr

    print(f"PRE_MAY n credit={pre_c:.2f} debit={pre_d:.2f} net={pre_c-pre_d:.2f}")
    print(f"FIELD_OPENING+PRE = {num(vendor['opening_balance'])+pre_c-pre_d:.2f} (PDF May open 90650)")
    print(f"ALL_LIVE credit={tot_c:.2f} debit={tot_d:.2f} calc_current={num(vendor['opening_balance'])+tot_c-tot_d:.2f} stored={num(vendor['current_balance']):.2f}")

    run = num(vendor["opening_balance"]) + pre_c - pre_d
    print("\nMONTH vs PDF")
    for m in sorted(set(list(month) + list(PDF))):
        rec = month.get(m, {"n": 0, "c": 0.0, "d": 0.0})
        exp = PDF.get(m)
        if exp:
            dw = rec["c"] - exp["work"]
            dp = rec["d"] - exp["paid"]
            live_close = run + rec["c"] - rec["d"]
            print(
                f"{m} n={rec['n']} work={rec['c']:.2f} paid={rec['d']:.2f} "
                f"PDF work={exp['work']:.2f} paid={exp['paid']:.2f} "
                f"dWork={dw:.2f} dPaid={dp:.2f} "
                f"liveOpen={run:.2f} pdfOpen={exp['open']:.2f} "
                f"liveClose={live_close:.2f} pdfClose={exp['close']:.2f}"
            )
            run = live_close
        else:
            live_close = run + rec["c"] - rec["d"]
            print(f"{m} n={rec['n']} work={rec['c']:.2f} paid={rec['d']:.2f} (no PDF) liveOpen={run:.2f} liveClose={live_close:.2f}")
            run = live_close
    print(f"RUNNING_END {run:.2f}")
finally:
    db.close()
