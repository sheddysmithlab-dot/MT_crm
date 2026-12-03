"""Soft-delete UUID vendor vouchers whose same-day same-amt payment is already linked to v_*."""
from __future__ import annotations

from datetime import datetime, timezone

from app.db.models_module_lists import VendorLedgerEntry
from app.db.registry import RESOURCE_MODELS
from app.db.session import SessionLocal

START, END = "2026-05-01", "2026-11-01"
SHANU = "d6ffb705-755a-4fbb-8ef7-104ff37b565d"


def day(v) -> str:
    return str(v or "")[:10]


def debit(r) -> float:
    return round(float(getattr(r, "debit_amount", None) or getattr(r, "debit", None) or 0), 2)


def credit(r) -> float:
    return round(float(getattr(r, "credit_amount", None) or getattr(r, "credit", None) or 0), 2)


def veh(r) -> str:
    return (getattr(r, "vehicle_no", None) or "").strip().upper().replace(" ", "")


def main() -> None:
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    db = SessionLocal()
    Voucher = RESOURCE_MODELS["vouchers"]
    try:
        payments = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at and START <= day(r.entry_date) < END and debit(r) > 0
        ]
        vouchers = [
            r
            for r in db.query(Voucher).all()
            if not getattr(r, "deleted_at", None)
            and str(getattr(r, "payee_type", "") or "").lower() == "vendor"
            and START <= day(getattr(r, "voucher_date", None) or getattr(r, "date", None)) < END
        ]
        linked = {str(r.reference_id or "") for r in payments if r.reference_id}
        dropped = 0
        for v in vouchers:
            if str(v.id) in linked:
                continue
            if str(v.id).startswith("v_"):
                continue  # keep true v_* orphans
            payee = str(getattr(v, "payee_id", "") or "")
            d = day(getattr(v, "voucher_date", None) or getattr(v, "date", None))
            amt = round(float(getattr(v, "amount", None) or 0), 2)
            already = [
                p
                for p in payments
                if str(p.vendor_id or "") == payee
                and day(p.entry_date) == d
                and debit(p) == amt
                and str(p.reference_id or "").startswith("v_")
            ]
            if not already:
                print("keep UUID no v_* payment", v.id, d, amt, (getattr(v, "particulars", None) or "")[:40])
                continue
            v.deleted_at = now
            if hasattr(v, "updated_at"):
                v.updated_at = now
            dropped += 1
            print("drop UUID", str(v.id)[:36], d, amt, "linked_via", already[0].reference_id)
        db.commit()
        print("COMMITTED dropped", dropped)

        payments2 = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at and START <= day(r.entry_date) < END and debit(r) > 0
        ]
        vouchers2 = [
            r
            for r in db.query(Voucher).all()
            if not getattr(r, "deleted_at", None)
            and str(getattr(r, "payee_type", "") or "").lower() == "vendor"
            and START <= day(getattr(r, "voucher_date", None) or getattr(r, "date", None)) < END
        ]
        linked2 = {str(r.reference_id or "") for r in payments2 if r.reference_id}
        print(
            "AFTER payments",
            len(payments2),
            "vouchers",
            len(vouchers2),
            "orphans",
            sum(1 for v in vouchers2 if str(v.id) not in linked2),
            "unlinked pays",
            [(p.id, day(p.entry_date), debit(p), (p.work or p.particulars or "")[:40]) for p in payments2 if not p.reference_id],
        )
        hit = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at
            and r.vendor_id == SHANU
            and day(r.entry_date) == "2026-06-01"
            and "2478" in veh(r)
        ]
        print("GE 2478 rows", len(hit))
        for r in hit:
            print(" ", r.id, credit(r), debit(r), r.reference_type, (r.work or "")[:60])
    finally:
        db.close()


if __name__ == "__main__":
    main()
