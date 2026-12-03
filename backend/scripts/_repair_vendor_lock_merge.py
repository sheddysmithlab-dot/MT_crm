"""Undo accidental orphan-voucher ledger inserts; restore Jul-8 dual 10k; delete MATCH UUID vouchers."""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from app.db.models_module_lists import VendorLedgerEntry
from app.db.registry import RESOURCE_MODELS
from app.db.session import SessionLocal

BACKUP = Path("/tmp/_backup_vendor_lock_merge_2026-11-16.json")
START, END = "2026-05-01", "2026-11-01"
RESTORE_LEDGER_ID = "vle_1785396420783"  # Jul 8 google-pe 10k, wrongly merged into phone-pe


def day(v) -> str:
    return str(v or "")[:10]


def debit(r) -> float:
    return round(float(getattr(r, "debit_amount", None) or getattr(r, "debit", None) or 0), 2)


def main() -> None:
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    created_ids = [x["ledger_id"] for x in data.get("created_ledger") or []]
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    db = SessionLocal()
    Voucher = RESOURCE_MODELS["vouchers"]
    try:
        killed = 0
        for lid in created_ids:
            row = db.get(VendorLedgerEntry, lid)
            if row and not row.deleted_at:
                row.deleted_at = now
                row.updated_at = now
                killed += 1
        restored = 0
        row = db.get(VendorLedgerEntry, RESTORE_LEDGER_ID)
        if row and row.deleted_at:
            row.deleted_at = None
            row.updated_at = now
            restored = 1

        db.commit()
        print("soft-deleted created ledgers", killed, "of", len(created_ids))
        print("restored jul8 google-pe", restored, RESTORE_LEDGER_ID)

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
        print("live payments", len(payments), "vendor vouchers", len(vouchers), "linked voucher ids", len(linked))

        def vday(v):
            return day(getattr(v, "voucher_date", None) or getattr(v, "date", None))

        def vamt(v):
            return round(float(getattr(v, "amount", None) or 0), 2)

        orphans = [v for v in vouchers if str(v.id) not in linked]
        print("orphan vouchers", len(orphans))

        # Why MATCH missed: print fingerprint vs linked siblings
        by_fp = defaultdict(list)
        for v in vouchers:
            by_fp[(str(getattr(v, "payee_id", "") or ""), vday(v), vamt(v))].append(v)

        match_drop = []
        true_orphan = []
        for v in orphans:
            fp = (str(getattr(v, "payee_id", "") or ""), vday(v), vamt(v))
            sibs = [x for x in by_fp[fp] if str(x.id) in linked and x.id != v.id]
            print(
                "ORPHAN",
                str(v.id)[:36],
                fp[1],
                fp[2],
                (getattr(v, "particulars", None) or "")[:40],
                "linked_sibs",
                len(sibs),
                "ids_in_group",
                [str(x.id)[:18] for x in by_fp[fp]],
                "linked?",
                [str(x.id)[:18] for x in sibs],
            )
            if sibs:
                match_drop.append((v, sibs[0]))
            else:
                true_orphan.append(v)

        print("MATCH drop", len(match_drop), "true orphan", len(true_orphan))
        for v, keep in match_drop:
            v.deleted_at = now
            if hasattr(v, "updated_at"):
                v.updated_at = now
            print(" drop MATCH voucher", str(v.id)[:36], "keep", str(keep.id)[:36])

        created = []
        for v in true_orphan:
            # only the two known NO_LEDGER cases, or any voucher with no sibling payment either
            payee = str(getattr(v, "payee_id", "") or "")
            amt = vamt(v)
            d = vday(v)
            has_pay = [
                p
                for p in payments
                if str(p.vendor_id or "") == payee and day(p.entry_date) == d and debit(p) == amt
            ]
            print(
                " TRUE_ORPHAN",
                str(v.id)[:36],
                d,
                amt,
                (getattr(v, "particulars", None) or "")[:50],
                "same-amt payments",
                len(has_pay),
            )
            if has_pay:
                # link first unlinked else first
                target = next((p for p in has_pay if not p.reference_id), has_pay[0])
                if not target.reference_id:
                    target.reference_id = v.id
                    target.reference_type = "voucher"
                    target.updated_at = now
                    print("  linked existing payment", target.id, "->", v.id)
                else:
                    print("  payment already linked to", target.reference_id, "leave orphan voucher?")
            else:
                from app.db.models_module_lists import VendorLedgerEntry as VLE
                import uuid as _uuid

                lid = f"vle_{_uuid.uuid4().hex[:12]}"
                text = getattr(v, "particulars", None) or "Payment Voucher"
                row = VLE(
                    id=lid,
                    vendor_id=payee,
                    vendorId=payee,
                    entry_date=d,
                    date=d,
                    work=text,
                    particulars=text,
                    category="Payment",
                    debit_amount=amt,
                    credit_amount=0,
                    debit=amt,
                    credit=0,
                    payment_mode=getattr(v, "payment_mode", None) or "cash",
                    reference_type="voucher",
                    reference_id=v.id,
                    reference_no=getattr(v, "voucher_no", None),
                    entry_type="voucher",
                    created_at=now,
                    updated_at=now,
                )
                db.add(row)
                created.append((lid, v.id, d, amt, text[:40]))
                print("  created ledger", lid)

        db.commit()
        print("COMMITTED match_drop", len(match_drop), "new ledger", len(created))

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
            sum(1 for r in payments2 if not r.reference_id),
        )
        pg = defaultdict(list)
        for r in payments2:
            pg[(r.vendor_id, day(r.entry_date), debit(r))].append(r)
        multi = {k: v for k, v in pg.items() if len(v) > 1}
        print("same-day-amt payment groups", len(multi))
        for k, group in sorted(multi.items(), key=lambda x: x[0][1])[:20]:
            print(
                " ",
                k[1],
                k[2],
                [
                    (
                        (x.work or x.particulars or "")[:28],
                        x.payment_mode,
                        str(x.id)[:18],
                        bool(x.reference_id),
                    )
                    for x in group
                ],
            )
    finally:
        db.close()


if __name__ == "__main__":
    main()
