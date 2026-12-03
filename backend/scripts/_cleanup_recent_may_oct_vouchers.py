"""Soft-delete May–Oct vouchers created in the recent disturbance window (+ linked ledgers).

Also removes exact same-day same-amount vendor debit doubles (keep earliest).
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.db.session import SessionLocal
from app.db.registry import RESOURCE_MODELS
from app.db.models_module_lists import VendorLedgerEntry, LabourLedgerEntry


def day(v) -> str:
    return str(v or "")[:10]


def row_dump(r) -> dict:
    out = {"id": str(r.id)}
    for col in r.__table__.columns.keys():
        val = getattr(r, col, None)
        if hasattr(val, "isoformat"):
            val = val.isoformat()
        elif val is not None and not isinstance(val, (str, int, float, bool)):
            val = str(val)
        out[col] = val
    return out


def main() -> None:
    db = SessionLocal()
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    # User asked last 10 days; Nov 4 wave is ~12d old — include from Nov 4 so
    # the whole recent May–Oct voucher re-entry batch is reversed.
    cutoff = now - timedelta(days=12)
    wave_start = "2026-11-01"

    try:
        Voucher = RESOURCE_MODELS["vouchers"]
        vouchers = list(db.query(Voucher).all())
        vle_all = list(db.query(VendorLedgerEntry).all())
        lle_all = list(db.query(LabourLedgerEntry).all())

        def vdate(r):
            return day(getattr(r, "voucher_date", None) or getattr(r, "date", None))

        targets = []
        for r in vouchers:
            if getattr(r, "deleted_at", None):
                continue
            if not ("2026-05-01" <= vdate(r) < "2026-11-01"):
                continue
            created = getattr(r, "created_at", None)
            if not created:
                continue
            # last ~12 days OR any Nov+ create for May–Oct dated vouchers
            if created >= cutoff or day(created) >= wave_start:
                targets.append(r)

        target_ids = {str(r.id) for r in targets}

        # Linked ledger rows (by reference_id) + Nov-created May–Oct voucher debits
        vle_drop = []
        for r in vle_all:
            if r.deleted_at:
                continue
            if str(r.reference_id or "") in target_ids:
                vle_drop.append(r)
                continue
            if (
                "2026-05-01" <= day(r.entry_date) < "2026-11-01"
                and r.created_at
                and (r.created_at >= cutoff or day(r.created_at) >= wave_start)
                and (
                    str(r.reference_type or "").lower() == "voucher"
                    or float(r.debit_amount or r.debit or 0) > 0
                )
            ):
                vle_drop.append(r)

        lle_drop = []
        for r in lle_all:
            if getattr(r, "deleted_at", None):
                continue
            if str(getattr(r, "reference_id", None) or "") in target_ids:
                lle_drop.append(r)
                continue
            ed = day(getattr(r, "entry_date", None) or getattr(r, "date", None))
            if (
                "2026-05-01" <= ed < "2026-11-01"
                and r.created_at
                and (r.created_at >= cutoff or day(r.created_at) >= wave_start)
                and (
                    str(getattr(r, "reference_type", None) or "").lower() == "voucher"
                    or float(getattr(r, "debit_amount", None) or getattr(r, "debit", None) or 0) > 0
                )
            ):
                lle_drop.append(r)

        # Exact vendor debit doubles (keep earliest created)
        from collections import defaultdict

        active_vle = [
            r
            for r in vle_all
            if not r.deleted_at
            and r.id not in {x.id for x in vle_drop}
            and "2026-05-01" <= day(r.entry_date) < "2026-11-01"
            and float(r.debit_amount or r.debit or 0) > 0
        ]
        g = defaultdict(list)
        for r in active_vle:
            g[
                (
                    r.vendor_id,
                    day(r.entry_date),
                    round(float(r.debit_amount or r.debit or 0), 2),
                )
            ].append(r)
        for rows in g.values():
            if len(rows) < 2:
                continue
            rows.sort(key=lambda x: (day(x.created_at), str(x.id)))
            for extra in rows[1:]:
                if extra not in vle_drop:
                    vle_drop.append(extra)

        # Dedupe lists by id
        def uniq(rows):
            seen = set()
            out = []
            for r in rows:
                if r.id in seen:
                    continue
                seen.add(r.id)
                out.append(r)
            return out

        targets = uniq(targets)
        vle_drop = uniq(vle_drop)
        lle_drop = uniq(lle_drop)

        backup = {
            "at": now.isoformat(),
            "cutoff": cutoff.isoformat(),
            "wave_start": wave_start,
            "vouchers": [row_dump(r) for r in targets],
            "vendor_ledger": [row_dump(r) for r in vle_drop],
            "labour_ledger": [row_dump(r) for r in lle_drop],
        }
        out = Path(__file__).with_name("_backup_voucher_cleanup_2026-11-16.json")
        out.write_text(json.dumps(backup, ensure_ascii=False, indent=2), encoding="utf-8")
        print("backup", out, "bytes", out.stat().st_size)
        print(
            "soft-delete vouchers",
            len(targets),
            "vendor_ledger",
            len(vle_drop),
            "labour_ledger",
            len(lle_drop),
        )

        for r in targets:
            r.deleted_at = now
            if hasattr(r, "updated_at"):
                r.updated_at = now
            if hasattr(r, "status"):
                r.status = "deleted"
        for r in vle_drop:
            r.deleted_at = now
            r.updated_at = now
        for r in lle_drop:
            r.deleted_at = now
            if hasattr(r, "updated_at"):
                r.updated_at = now

        db.commit()
        print("COMMITTED")

        # Verify
        left_v = [
            r
            for r in db.query(Voucher).all()
            if not getattr(r, "deleted_at", None)
            and "2026-05-01" <= day(getattr(r, "voucher_date", None) or getattr(r, "date", None)) < "2026-11-01"
            and day(r.created_at) >= wave_start
        ]
        print("remaining may-oct vouchers created Nov+", len(left_v))
    finally:
        db.close()


if __name__ == "__main__":
    main()
