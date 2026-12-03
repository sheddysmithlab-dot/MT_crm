"""Remaining May–Oct vendor work/payment near-duplicates, including GE 2478."""
from __future__ import annotations

from collections import defaultdict

from app.db.session import SessionLocal
from app.db.models_module_lists import VendorLedgerEntry
from app.db.models_extra import Vendor
from app.db.registry import RESOURCE_MODELS


def day(v):
    return str(v or "")[:10]


def norm(s):
    return " ".join(str(s or "").lower().split())


def veh(r):
    return (r.vehicle_no or r.vehicleNo or r.reference_no or "").strip().upper().replace(" ", "")


def debit(r):
    return round(float(r.debit_amount or r.debit or 0), 2)


def credit(r):
    return round(float(r.credit_amount or r.credit or 0), 2)


def main():
    db = SessionLocal()
    try:
        vendors = {v.id: (v.name or "").strip() for v in db.query(Vendor).all() if not v.deleted_at}
        shanu = "d6ffb705-755a-4fbb-8ef7-104ff37b565d"
        rows = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at and "2026-05-01" <= day(r.entry_date) < "2026-11-01"
        ]
        print("live may-oct", len(rows))

        hit = [
            r
            for r in rows
            if r.vendor_id == shanu
            and day(r.entry_date) == "2026-06-01"
            and "2478" in (r.vehicle_no or "")
        ]
        print("GE 2478 01-Jun rows", len(hit))
        for r in hit:
            print(
                r.id[:36],
                credit(r),
                debit(r),
                r.reference_type,
                bool(r.reference_id),
                (r.work or r.particulars or "")[:80],
            )

        # work: same vendor+date+vehicle, multiple credits
        g = defaultdict(list)
        for r in rows:
            if credit(r) <= 0:
                continue
            g[(r.vendor_id, day(r.entry_date), veh(r))].append(r)
        multi = {k: v for k, v in g.items() if len(v) > 1}
        similar = 0
        print("same vendor+date+veh credit multi groups", len(multi))
        for k, group in sorted(multi.items(), key=lambda x: x[0][1])[:40]:
            works = [norm(x.work or x.particulars)[:60] for x in group]
            amts = [credit(x) for x in group]
            # similar if one work is prefix of another or equal
            is_sim = False
            for i, a in enumerate(works):
                for b in works[i + 1 :]:
                    if a and b and (a == b or a[:40] == b[:40] or a in b or b in a):
                        is_sim = True
            if is_sim:
                similar += 1
                print(
                    "SIM",
                    vendors.get(k[0], "?")[:16],
                    k[1],
                    k[2],
                    amts,
                    works[0][:50],
                    "n",
                    len(group),
                )
        print("similar-work groups", similar, "of", len(multi))

        # payment: debit without voucher vs with voucher same day amt
        pays = [r for r in rows if debit(r) > 0]
        pg = defaultdict(list)
        for r in pays:
            pg[(r.vendor_id, day(r.entry_date), debit(r))].append(r)
        print("payment same-day-amt groups >1", sum(1 for v in pg.values() if len(v) > 1))

        V = RESOURCE_MODELS["vouchers"]
        vouchers = [
            r
            for r in db.query(V).all()
            if not getattr(r, "deleted_at", None)
            and str(getattr(r, "payee_type", "") or "").lower() == "vendor"
            and "2026-05-01"
            <= day(getattr(r, "voucher_date", None) or getattr(r, "date", None))
            < "2026-11-01"
        ]
        linked = {str(r.reference_id or "") for r in pays if r.reference_id}
        orphan_v = [r for r in vouchers if str(r.id) not in linked]
        unlinked_pay = [r for r in pays if not r.reference_id]
        print("vendor vouchers may-oct", len(vouchers), "orphan vouchers", len(orphan_v), "unlinked payments", len(unlinked_pay))
    finally:
        db.close()


if __name__ == "__main__":
    main()
