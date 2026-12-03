"""Soft-delete vendor payment twins that share the same voucher reference_id.

SHANU-like pattern: vle_* row + UUID row, same voucher, dates often adjacent.
Keep the stronger row (voucher-linked + vle_* preferred). Soft-delete extras.
Recalc current_balance for touched vendors.
Does NOT touch SHANU genuine same-day different-voucher dual payments.
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from datetime import datetime

from sqlalchemy import text

from app.db.session import SessionLocal

APPLY = "apply" in sys.argv
NOW = datetime.utcnow()
FROM_D, TO_D = "2026-05-01", "2026-10-31"


def num(v):
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def day(v):
    return str(v or "")[:10]


def score(r) -> tuple:
    ref_voucher = 1 if str(r.get("reference_type") or "").lower() == "voucher" else 0
    has_ref = 1 if str(r.get("reference_id") or "").strip() else 0
    has_mode = 1 if str(r.get("payment_mode") or "").strip() else 0
    is_vle = 1 if str(r["id"]).startswith("vle_") else 0
    return (ref_voucher, has_ref, has_mode, is_vle, day(r.get("created_at")), str(r["id"]))


db = SessionLocal()
actions = []
backup = []
touched = set()
try:
    rows = db.execute(
        text(
            """
            SELECT id, vendor_id, entry_date, work, particulars,
                   debit_amount, credit_amount, debit, credit,
                   reference_type, reference_id, entry_type, payment_mode, created_at
            FROM crm_vendor_ledger_entries
            WHERE deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
              AND COALESCE(debit_amount, debit, 0) > 0
              AND reference_id IS NOT NULL AND reference_id <> ''
            """
        ),
        {"a": FROM_D, "b": TO_D},
    ).mappings().all()

    by_ref = defaultdict(list)
    for r in rows:
        by_ref[(r["vendor_id"], str(r["reference_id"]).strip())].append(dict(r))

    for (vid, ref), group in sorted(by_ref.items()):
        if len(group) < 2:
            continue
        ranked = sorted(group, key=score, reverse=True)
        keep = ranked[0]
        for extra in ranked[1:]:
            # safety: same amount (within 1 rupee)
            keep_amt = num(keep.get("debit_amount")) or num(keep.get("debit"))
            extra_amt = num(extra.get("debit_amount")) or num(extra.get("debit"))
            if abs(keep_amt - extra_amt) > 1:
                actions.append(
                    {
                        "op": "skip_amt_mismatch",
                        "vendor_id": vid,
                        "ref": ref,
                        "keep": keep["id"],
                        "drop": extra["id"],
                        "keep_amt": keep_amt,
                        "drop_amt": extra_amt,
                    }
                )
                continue
            backup.append({"keep": keep, "drop": extra})
            actions.append(
                {
                    "op": "delete",
                    "vendor_id": vid,
                    "ref": ref,
                    "keep_id": keep["id"],
                    "drop_id": extra["id"],
                    "keep_date": day(keep.get("entry_date")),
                    "drop_date": day(extra.get("entry_date")),
                    "amount": extra_amt,
                    "reason": "same voucher payment twin",
                }
            )
            touched.add(vid)
            if APPLY:
                db.execute(
                    text(
                        """
                        UPDATE crm_vendor_ledger_entries
                        SET deleted_at=:now, updated_at=:now, status='deleted'
                        WHERE id=:id AND deleted_at IS NULL
                        """
                    ),
                    {"now": NOW, "id": extra["id"]},
                )

    if APPLY and touched:
        for vid in touched:
            tot = db.execute(
                text(
                    """
                    SELECT
                      COALESCE(SUM(COALESCE(credit_amount, credit, 0)),0) c,
                      COALESCE(SUM(COALESCE(debit_amount, debit, 0)),0) d
                    FROM crm_vendor_ledger_entries
                    WHERE vendor_id=:id AND deleted_at IS NULL
                      AND LOWER(COALESCE(particulars,'')) <> 'opening balance'
                      AND LOWER(COALESCE(reference_type,'')) <> 'opening'
                    """
                ),
                {"id": vid},
            ).mappings().first()
            opening = db.execute(
                text("SELECT opening_balance FROM crm_vendors WHERE id=:id"),
                {"id": vid},
            ).scalar()
            if opening is None:
                actions.append({"op": "balance_skip_no_vendor", "vendor_id": vid})
                continue
            new_bal = float(opening or 0) + float(tot["c"] or 0) - float(tot["d"] or 0)
            db.execute(
                text("UPDATE crm_vendors SET current_balance=:b, updated_at=:now WHERE id=:id"),
                {"b": new_bal, "now": NOW, "id": vid},
            )
            actions.append(
                {
                    "op": "balance",
                    "vendor_id": vid,
                    "opening": float(opening or 0),
                    "credit": float(tot["c"]),
                    "debit": float(tot["d"]),
                    "current": new_bal,
                }
            )
        db.commit()

        def jsonable(obj):
            if isinstance(obj, dict):
                return {k: jsonable(v) for k, v in obj.items()}
            if isinstance(obj, list):
                return [jsonable(v) for v in obj]
            if hasattr(obj, "isoformat"):
                return obj.isoformat()
            if type(obj).__name__ in ("Decimal",):
                return float(obj)
            return obj

        path = "/tmp/_backup_vendor_ref_dup_2026-11-16.json"
        with open(path, "w", encoding="utf-8") as f:
            json.dump(
                {"when": NOW.isoformat(), "backup": jsonable(backup), "actions": jsonable(actions)},
                f,
                ensure_ascii=False,
                indent=2,
            )
        print("BACKUP", path)
    else:
        db.rollback()
        print("DRY_RUN")

    print("ACTIONS", len(actions))
    by_op = defaultdict(int)
    for a in actions:
        by_op[a["op"]] += 1
        print(a)
    print("BY_OP", dict(by_op))

    # verify remaining ref dups
    rows2 = db.execute(
        text(
            """
            SELECT vendor_id, reference_id, COUNT(*) c
            FROM crm_vendor_ledger_entries
            WHERE deleted_at IS NULL
              AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN :a AND :b
              AND COALESCE(debit_amount, debit, 0) > 0
              AND reference_id IS NOT NULL AND reference_id <> ''
            GROUP BY vendor_id, reference_id
            HAVING COUNT(*) > 1
            """
        ),
        {"a": FROM_D, "b": TO_D},
    ).mappings().all()
    print("REMAINING_REF_DUP_GROUPS", len(rows2))
    for r in rows2:
        print(dict(r))
finally:
    db.close()
