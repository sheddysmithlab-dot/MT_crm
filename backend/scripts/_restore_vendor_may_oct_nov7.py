"""Restore May–Oct vendor data to 2026-11-07 23:59:59 checkpoint (PITR via soft-delete).

No Nov-7 SQL dump exists on disk/VPS. Reconstruct from row created_at / deleted_at:
  - REVIVE rows that were live at checkpoint but soft-deleted later
  - SOFT-DELETE rows created after the checkpoint

Scope:
  - crm_vendor_ledger_entries (entry_date May–Oct 2026)
  - crm_vouchers (payee_type=vendor, voucher_date May–Oct 2026)
"""
from __future__ import annotations

import json
from collections import Counter
from datetime import datetime
from pathlib import Path

from app.db.session import SessionLocal
from app.db.registry import RESOURCE_MODELS
from app.db.models_module_lists import VendorLedgerEntry

CHECKPOINT = datetime(2026, 11, 7, 23, 59, 59)
RANGE_START = "2026-05-01"
RANGE_END = "2026-11-01"


def day(v) -> str:
    return str(v or "")[:10]


def as_naive(dt):
    if dt is None:
        return None
    if getattr(dt, "tzinfo", None) is not None:
        return dt.replace(tzinfo=None)
    return dt


def existed_at_checkpoint(created_at, deleted_at) -> bool:
    c = as_naive(created_at)
    d = as_naive(deleted_at)
    if c is None or c > CHECKPOINT:
        return False
    if d is not None and d <= CHECKPOINT:
        return False
    return True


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


def main() -> None:
    db = SessionLocal()
    now = datetime.utcnow()
    try:
        Voucher = RESOURCE_MODELS["vouchers"]

        def vdate(r):
            return day(getattr(r, "voucher_date", None) or getattr(r, "date", None))

        may_oct_vle = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if RANGE_START <= day(r.entry_date) < RANGE_END
        ]
        may_oct_vouchers = [
            r
            for r in db.query(Voucher).all()
            if RANGE_START <= vdate(r) < RANGE_END
            and str(getattr(r, "payee_type", "") or "").lower() == "vendor"
        ]

        revive_vle, delete_vle = [], []
        for r in may_oct_vle:
            want = existed_at_checkpoint(r.created_at, r.deleted_at)
            live = r.deleted_at is None
            if want and not live:
                revive_vle.append(r)
            elif (not want) and live:
                delete_vle.append(r)

        revive_v, delete_v = [], []
        for r in may_oct_vouchers:
            want = existed_at_checkpoint(r.created_at, r.deleted_at)
            live = getattr(r, "deleted_at", None) is None
            if want and not live:
                revive_v.append(r)
            elif (not want) and live:
                delete_v.append(r)

        expected_vle = sum(1 for r in may_oct_vle if existed_at_checkpoint(r.created_at, r.deleted_at))
        expected_v = sum(
            1 for r in may_oct_vouchers if existed_at_checkpoint(r.created_at, r.deleted_at)
        )

        backup = {
            "checkpoint": CHECKPOINT.isoformat(),
            "at": now.isoformat(),
            "plan": {
                "revive_vendor_ledger": len(revive_vle),
                "delete_vendor_ledger": len(delete_vle),
                "revive_vendor_vouchers": len(revive_v),
                "delete_vendor_vouchers": len(delete_v),
                "expected_live_vendor_ledger": expected_vle,
                "expected_live_vendor_vouchers": expected_v,
            },
            "revive_vendor_ledger_ids": [str(r.id) for r in revive_vle],
            "delete_vendor_ledger_ids": [str(r.id) for r in delete_vle],
            "revive_vendor_voucher_ids": [str(r.id) for r in revive_v],
            "delete_vendor_voucher_ids": [str(r.id) for r in delete_v],
            "revive_vendor_ledger": [dump_row(r) for r in revive_vle],
            "delete_vendor_ledger": [dump_row(r) for r in delete_vle],
            "revive_vendor_vouchers": [dump_row(r) for r in revive_v],
            "delete_vendor_vouchers": [dump_row(r) for r in delete_v],
        }
        out = Path(__file__).with_name("_backup_before_nov7_vendor_restore.json")
        out.write_text(json.dumps(backup, ensure_ascii=False, indent=2), encoding="utf-8")
        print("backup", out)
        print("plan", json.dumps(backup["plan"], indent=2))

        for r in revive_vle:
            r.deleted_at = None
            r.updated_at = now
            if hasattr(r, "status") and str(r.status or "").lower() == "deleted":
                r.status = "active"
        for r in delete_vle:
            r.deleted_at = now
            r.updated_at = now
        for r in revive_v:
            r.deleted_at = None
            if hasattr(r, "updated_at"):
                r.updated_at = now
            if hasattr(r, "status") and str(getattr(r, "status", "") or "").lower() == "deleted":
                r.status = "active"
        for r in delete_v:
            r.deleted_at = now
            if hasattr(r, "updated_at"):
                r.updated_at = now
            if hasattr(r, "status"):
                r.status = "deleted"

        db.commit()
        print("COMMITTED")

        live_vle = [
            r
            for r in db.query(VendorLedgerEntry).all()
            if r.deleted_at is None and RANGE_START <= day(r.entry_date) < RANGE_END
        ]
        live_v = [
            r
            for r in db.query(Voucher).all()
            if getattr(r, "deleted_at", None) is None
            and RANGE_START <= vdate(r) < RANGE_END
            and str(getattr(r, "payee_type", "") or "").lower() == "vendor"
        ]
        after_vle = [
            r for r in live_vle if as_naive(r.created_at) and as_naive(r.created_at) > CHECKPOINT
        ]
        after_v = [
            r for r in live_v if as_naive(r.created_at) and as_naive(r.created_at) > CHECKPOINT
        ]
        print("live may-oct vendor_ledger", len(live_vle), "expected", expected_vle)
        print("live may-oct vendor vouchers", len(live_v), "expected", expected_v)
        print("live created after checkpoint vle", len(after_vle), "vouchers", len(after_v))
        print("vle by month", dict(Counter(day(r.entry_date)[:7] for r in live_vle)))
        print("vouchers by month", dict(Counter(vdate(r)[:7] for r in live_v)))
    finally:
        db.close()


if __name__ == "__main__":
    main()
