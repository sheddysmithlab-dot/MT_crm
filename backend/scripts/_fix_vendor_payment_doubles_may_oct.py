"""Soft-delete May–Oct vendor payment doubles.

Screenshot pattern: same vendor + date + amount appears twice —
  1) vle_* row with payment_mode (UPI/CASH) + reference_id
  2) UUID twin, same work text (phone pe / nagd), empty payment_mode

Keep the richer voucher-linked row; drop the twin ledger row.
If the dropped row's voucher is unused by any live ledger, drop that voucher too.
Also drop remaining exact voucher-table duplicates (keep earliest).
"""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from app.db.session import SessionLocal
from app.db.models_module_lists import VendorLedgerEntry
from app.db.models_extra import Vendor
from app.db.registry import RESOURCE_MODELS


def day(v) -> str:
    return str(v or "")[:10]


def norm(s) -> str:
    return " ".join(str(s or "").lower().split())


def debit(r) -> float:
    return round(float(r.debit_amount or r.debit or 0), 2)


def dump_row(r) -> dict:
    out = {}
    for col in r.__table__.columns.keys():
        val = getattr(r, col, None)
        if hasattr(val, "isoformat"):
            val = val.isoformat()
        elif val is not None and not isinstance(val, (str, int, float, bool)):
            val = str(val)
        out[col] = val
    return out


def score(r) -> tuple:
    ref = 1 if str(r.reference_type or "").lower() == "voucher" else 0
    has_refid = 1 if str(r.reference_id or "").strip() else 0
    has_mode = 1 if str(r.payment_mode or "").strip() else 0
    is_vle = 1 if str(r.id).startswith("vle_") else 0
    return (ref, has_refid, has_mode, is_vle, day(r.created_at) or "", str(r.id))


def main() -> None:
    db = SessionLocal()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    try:
        vendors = {
            v.id: (v.name or "").strip()
            for v in db.query(Vendor).all()
            if not getattr(v, "deleted_at", None)
        }
        Voucher = RESOURCE_MODELS["vouchers"]

        payments = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at
            and "2026-05-01" <= day(r.entry_date) < "2026-11-01"
            and debit(r) > 0
        ]

        g = defaultdict(list)
        for r in payments:
            g[(r.vendor_id, day(r.entry_date), debit(r))].append(r)

        drop_ledger = []
        keep_map = []
        for k, group in g.items():
            if len(group) < 2:
                continue
            ranked = sorted(group, key=score, reverse=True)
            keep = ranked[0]
            for extra in ranked[1:]:
                # Safety: only drop if same/empty work fingerprint OR extra is weaker twin
                extra_work = norm(extra.work or extra.particulars)
                keep_work = norm(keep.work or keep.particulars)
                same_text = extra_work == keep_work
                extra_weaker = score(keep)[:4] > score(extra)[:4]
                if same_text or extra_weaker:
                    drop_ledger.append(extra)
                    keep_map.append(
                        {
                            "vendor": vendors.get(k[0], k[0]),
                            "date": k[1],
                            "amount": k[2],
                            "keep_id": keep.id,
                            "drop_id": extra.id,
                            "keep_mode": keep.payment_mode,
                            "drop_work": (extra.work or extra.particulars or "")[:40],
                            "keep_ref": keep.reference_id,
                            "drop_ref": extra.reference_id,
                        }
                    )

        # Unique
        seen = set()
        uniq = []
        for r in drop_ledger:
            if r.id in seen:
                continue
            seen.add(r.id)
            uniq.append(r)
        drop_ledger = uniq

        # Voucher table exact dups
        vouchers = [
            r
            for r in db.query(Voucher).all()
            if not getattr(r, "deleted_at", None)
            and str(getattr(r, "payee_type", "") or "").lower() == "vendor"
            and "2026-05-01"
            <= day(getattr(r, "voucher_date", None) or getattr(r, "date", None))
            < "2026-11-01"
        ]
        vg = defaultdict(list)
        for r in vouchers:
            vg[
                (
                    str(getattr(r, "payee_id", "") or ""),
                    day(getattr(r, "voucher_date", None) or getattr(r, "date", None)),
                    round(float(getattr(r, "amount", 0) or 0), 2),
                    norm(getattr(r, "particulars", None) or getattr(r, "payment_mode", None)),
                )
            ].append(r)
        drop_vouchers = []
        for rows in vg.values():
            if len(rows) < 2:
                continue
            rows.sort(key=lambda x: (day(x.created_at), str(x.id)))
            drop_vouchers.extend(rows[1:])

        # If dropped ledger points at a voucher that no remaining live ledger uses, drop voucher
        live_after_ids = {r.id for r in drop_ledger}
        remaining_ref_ids = {
            str(r.reference_id)
            for r in payments
            if r.id not in live_after_ids and r.reference_id
        }
        orphan_vouchers = []
        for extra in drop_ledger:
            rid = str(extra.reference_id or "")
            if not rid or rid in remaining_ref_ids:
                continue
            v = db.get(Voucher, rid)
            if v and getattr(v, "deleted_at", None) is None:
                orphan_vouchers.append(v)

        for v in drop_vouchers + orphan_vouchers:
            if v not in drop_vouchers:
                drop_vouchers.append(v)

        seen_v = set()
        dv = []
        for v in drop_vouchers:
            if v.id in seen_v:
                continue
            seen_v.add(v.id)
            dv.append(v)
        drop_vouchers = dv

        backup = {
            "at": now.isoformat(),
            "keep_map": keep_map,
            "drop_ledger": [dump_row(r) for r in drop_ledger],
            "drop_vouchers": [dump_row(r) for r in drop_vouchers],
        }
        out = Path(__file__).with_name("_backup_vendor_payment_doubles_2026-11-16.json")
        out.write_text(json.dumps(backup, ensure_ascii=False, indent=2), encoding="utf-8")
        print("backup", out)
        print("drop ledger", len(drop_ledger), "drop vouchers", len(drop_vouchers))
        for m in keep_map:
            print(
                " ",
                str(m["vendor"])[:18],
                m["date"],
                m["amount"],
                "keep",
                str(m["keep_id"])[:22],
                "drop",
                str(m["drop_id"])[:22],
            )

        for r in drop_ledger:
            r.deleted_at = now
            r.updated_at = now
        for v in drop_vouchers:
            v.deleted_at = now
            if hasattr(v, "updated_at"):
                v.updated_at = now
            if hasattr(v, "status"):
                v.status = "deleted"
        db.commit()
        print("COMMITTED")

        # verify
        live_pay = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if not r.deleted_at
            and "2026-05-01" <= day(r.entry_date) < "2026-11-01"
            and debit(r) > 0
        ]
        g2 = defaultdict(list)
        for r in live_pay:
            g2[(r.vendor_id, day(r.entry_date), debit(r))].append(r)
        still = {k: v for k, v in g2.items() if len(v) > 1}
        print("remaining same-day same-amt payment groups", len(still), "extra", sum(len(v) - 1 for v in still.values()))
        print("live may-oct payment rows", len(live_pay))
    finally:
        db.close()


if __name__ == "__main__":
    main()
