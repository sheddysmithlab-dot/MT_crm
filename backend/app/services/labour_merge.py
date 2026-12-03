"""Merge two labour (employee) accounts that are the same person.

Typical case: the machine Emp Code was auto-attached to a placeholder account
(e.g. "haji sahab") while the real employee ("BASHARAT KHAN") exists without a
code. Assigning the code to the real account triggers a merge:

- source account's attendance, labour vouchers and labour ledger entries dated
  on/after LABOUR_LEDGER_LOCK_BEFORE move to the target account;
- the locked period (before the lock date) is never touched — those rows stay
  on the (soft-deleted) source account;
- a day the target already has stays as-is (existing row wins), the source
  duplicate is left behind;
- optionally machine rows that were created with ₹0 pay (placeholder had no
  rate) are re-priced with the target's CRM default rule;
- the Emp Code moves to the target, the source is soft-deleted and remembered
  in target.data_json.merged_from (machine name kept for display).
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models_extra import Labour, Voucher
from app.db.models_module_lists import LabourAttendance, LabourLedgerEntry


def _lock_before() -> str:
    return str(getattr(settings, "LABOUR_LEDGER_LOCK_BEFORE", "") or "").strip()[:10]


def _day(*values: Any) -> str:
    for v in values:
        if v in (None, ""):
            continue
        if isinstance(v, datetime):
            return v.strftime("%Y-%m-%d")
        return str(v).strip()[:10]
    return ""


def _extra(row: Any) -> dict[str, Any]:
    e = getattr(row, "data_json", None) or {}
    return dict(e) if isinstance(e, dict) else {}


def _touch(row: Any) -> None:
    if hasattr(row, "updated_at"):
        row.updated_at = datetime.utcnow()


def _reprice_machine_row(row: LabourAttendance, target: Labour) -> bool:
    """₹0 machine row → target's CRM default pay. Returns True when changed."""
    from app.services.etimeoffice_sync import _is_machine_row, labour_overtime_enabled, _std_hours

    if not _is_machine_row(row):
        return False
    if float(row.payment_amount or 0) != 0:
        return False
    rate = float(getattr(target, "daily_rate", 0) or 0)
    if rate <= 0:
        return False
    status = str(row.status or "")
    std = _std_hours()
    if status == "present":
        if labour_overtime_enabled(target):
            hours = float(row.hours_worked or 0) + float(row.overtime_hours or 0)
            pay = round(hours * rate / std, 2) if hours > 0 else round(rate, 2)
        else:
            pay = round(rate, 2)
    elif status == "half_day":
        pay = round(rate / 2.0, 2)
    else:
        return False
    row.payment_amount = pay
    extra = _extra(row)
    extra["payment_amount"] = pay
    extra["repriced_on_merge"] = True
    row.data_json = extra
    _touch(row)
    return True


def merge_labour_accounts(
    db: Session,
    *,
    target_id: str,
    source_id: str,
    code: Optional[str] = None,
    recalc_zero_payments: bool = True,
    dry_run: bool = False,
) -> dict[str, Any]:
    if not target_id or not source_id or target_id == source_id:
        raise HTTPException(status_code=400, detail="Pick two different employee accounts to merge")
    target = db.get(Labour, target_id)
    source = db.get(Labour, source_id)
    if not target or getattr(target, "deleted_at", None) is not None:
        raise HTTPException(status_code=404, detail="Target employee not found")
    if not source or getattr(source, "deleted_at", None) is not None:
        raise HTTPException(status_code=404, detail="Source employee not found (already merged/deleted?)")

    lock = _lock_before()
    now = datetime.utcnow()
    code = (code or source.code or target.code or "").strip() or None

    # ── attendance ──────────────────────────────────────────────────────────
    att_q = db.query(LabourAttendance).filter(LabourAttendance.labour_id == source.id)
    if hasattr(LabourAttendance, "deleted_at"):
        att_q = att_q.filter(LabourAttendance.deleted_at.is_(None))
    tgt_q = db.query(LabourAttendance).filter(LabourAttendance.labour_id == target.id)
    if hasattr(LabourAttendance, "deleted_at"):
        tgt_q = tgt_q.filter(LabourAttendance.deleted_at.is_(None))
    target_days = {_day(r.attendance_date, r.date) for r in tgt_q.all()}

    att_moved = att_conflict = att_locked = att_repriced = 0
    months: set[str] = set()
    for r in att_q.all():
        d = _day(r.attendance_date, r.date)
        if lock and d and d < lock:
            att_locked += 1
            continue
        if d in target_days:
            att_conflict += 1
            continue
        att_moved += 1
        months.add(d[:7])
        if dry_run:
            if recalc_zero_payments and float(r.payment_amount or 0) == 0 and str(r.status or "") in ("present", "half_day"):
                from app.services.etimeoffice_sync import _is_machine_row

                if _is_machine_row(r) and float(target.daily_rate or 0) > 0:
                    att_repriced += 1
            continue
        r.labour_id = target.id
        if hasattr(r, "labourId"):
            r.labourId = target.id
        extra = _extra(r)
        extra["labour_id"] = target.id
        extra["labourId"] = target.id
        extra["merged_from_labour_id"] = source.id
        r.data_json = extra
        _touch(r)
        if recalc_zero_payments and _reprice_machine_row(r, target):
            att_repriced += 1

    # ── vouchers (labour payments) ──────────────────────────────────────────
    v_q = db.query(Voucher).filter(Voucher.payee_id == source.id)
    if hasattr(Voucher, "deleted_at"):
        v_q = v_q.filter(Voucher.deleted_at.is_(None))
    v_moved = v_locked = 0
    for v in v_q.all():
        if str(v.payee_type or "").strip().lower() != "labour":
            continue
        d = _day(v.voucher_date, v.date)
        if lock and d and d < lock:
            v_locked += 1
            continue
        v_moved += 1
        if dry_run:
            continue
        v.payee_id = target.id
        v.payee_name = target.name
        extra = _extra(v)
        extra["payee_id"] = target.id
        extra["payee_name"] = target.name
        extra["merged_from_labour_id"] = source.id
        v.data_json = extra
        _touch(v)

    # ── ledger entries ──────────────────────────────────────────────────────
    l_q = db.query(LabourLedgerEntry).filter(LabourLedgerEntry.labour_id == source.id)
    if hasattr(LabourLedgerEntry, "deleted_at"):
        l_q = l_q.filter(LabourLedgerEntry.deleted_at.is_(None))
    l_moved = l_locked = 0
    for e in l_q.all():
        d = _day(e.entry_date, e.date)
        if lock and d and d < lock:
            l_locked += 1
            continue
        l_moved += 1
        if dry_run:
            continue
        e.labour_id = target.id
        if hasattr(e, "labourId"):
            e.labourId = target.id
        extra = _extra(e)
        extra["labour_id"] = target.id
        extra["labourId"] = target.id
        extra["merged_from_labour_id"] = source.id
        e.data_json = extra
        _touch(e)

    result: dict[str, Any] = {
        "dry_run": dry_run,
        "target": {"id": target.id, "name": target.name, "code": code},
        "source": {"id": source.id, "name": source.name, "code": source.code,
                   "opening_balance": float(source.opening_balance or 0)},
        "lock_before": lock or None,
        "attendance": {"moved": att_moved, "kept_target_existing": att_conflict,
                       "locked_left_on_source": att_locked, "repriced": att_repriced},
        "vouchers": {"moved": v_moved, "locked_left_on_source": v_locked},
        "ledger_entries": {"moved": l_moved, "locked_left_on_source": l_locked},
    }
    if dry_run:
        db.rollback()
        return result

    # ── accounts ────────────────────────────────────────────────────────────
    t_extra = _extra(target)
    merged_from = list(t_extra.get("merged_from") or [])
    merged_from.append({
        "id": source.id, "name": source.name, "code": source.code,
        "at": now.isoformat() + "Z",
        "attendance": att_moved, "vouchers": v_moved, "ledger_entries": l_moved,
    })
    t_extra["merged_from"] = merged_from
    if source.name and str(source.name).strip().lower() != str(target.name or "").strip().lower():
        t_extra["machine_name"] = source.name
    if code:
        t_extra["code"] = code
        target.code = code
    target.data_json = t_extra
    _touch(target)

    s_extra = _extra(source)
    s_extra["merged_into"] = target.id
    s_extra["merged_at"] = now.isoformat() + "Z"
    s_extra["code_before_merge"] = source.code
    s_extra["code"] = None
    source.code = None
    source.data_json = s_extra
    if hasattr(source, "deleted_at"):
        source.deleted_at = now
    source.status = "deleted"
    _touch(source)

    db.flush()

    # ── settle non-OT short-hours meter for touched months ──────────────────
    try:
        from app.services.etimeoffice_sync import _apply_short_hours_meter, labour_overtime_enabled

        if not labour_overtime_enabled(target):
            for m in sorted(months):
                _apply_short_hours_meter(db, target, m)
    except Exception as exc:  # noqa: BLE001
        print(f"[labour_merge] meter settle skipped: {exc}")

    db.commit()
    try:
        from app.core.cache import invalidate_on_resource_write

        for res in ("labour", "labour_attendance", "vouchers", "labour_ledger_entries"):
            invalidate_on_resource_write(res)
    except Exception:  # noqa: BLE001
        pass
    return result
