from collections import defaultdict
from app.db.session import SessionLocal
from app.db.models_module_lists import VendorLedgerEntry
from app.db.models_extra import Vendor
from app.db.registry import RESOURCE_MODELS


def day(v):
    return str(v or "")[:10]


def debit(r):
    return round(float(r.debit_amount or r.debit or 0), 2)


db = SessionLocal()
try:
    vendors = {v.id: (v.name or "").strip() for v in db.query(Vendor).all() if not v.deleted_at}
    V = RESOURCE_MODELS["vouchers"]
    pays = [
        r
        for r in db.query(VendorLedgerEntry).all()
        if not r.deleted_at
        and "2026-05-01" <= day(r.entry_date) < "2026-11-01"
        and debit(r) > 0
    ]
    vouchers = [
        r
        for r in db.query(V).all()
        if not getattr(r, "deleted_at", None)
        and str(getattr(r, "payee_type", "") or "").lower() == "vendor"
        and "2026-05-01" <= day(getattr(r, "voucher_date", None) or getattr(r, "date", None)) < "2026-11-01"
    ]
    linked = {str(r.reference_id or "") for r in pays if r.reference_id}
    orphan = [r for r in vouchers if str(r.id) not in linked]
    pay_keys = defaultdict(list)
    for r in pays:
        pay_keys[(r.vendor_id, day(r.entry_date), debit(r))].append(r)
    matchable = 0
    for r in orphan:
        k = (
            str(getattr(r, "payee_id", "") or ""),
            day(getattr(r, "voucher_date", None) or getattr(r, "date", None)),
            round(float(getattr(r, "amount", 0) or 0), 2),
        )
        hits = pay_keys.get(k, [])
        flag = "MATCH" if hits else "NO_LEDGER"
        if hits:
            matchable += 1
        print(
            flag,
            vendors.get(k[0], "?")[:16],
            k[1],
            k[2],
            str(r.id)[:22],
            (getattr(r, "particulars", None) or getattr(r, "payment_mode", None) or "")[:24],
            "ledger",
            [(x.id[:18], x.reference_id) for x in hits],
        )
    print("orphan", len(orphan), "matchable to existing payment", matchable)
finally:
    db.close()
