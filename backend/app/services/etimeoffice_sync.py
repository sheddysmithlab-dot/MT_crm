"""Pull eTimeOffice punches → CRM labour attendance.

Rules:
- New marks use the CRM's own pay defaults (present = daily_rate,
  half_day (<4h) = daily_rate/2); hours come from real IN→OUT.
  * Overtime tick ON  → actual hours + OT, paid (hours + OT) x hourly rate.
    Existing *machine* rows (not user-edited) are always re-priced from the
    latest punches so OT stays in sync after the tick is flipped on.
  * Overtime tick OFF → counted as 9h (full rate); short hours accrue per month,
    24h/month free, excess deducted on the month's last machine row.
    Existing rows are left alone (manual or earlier sync wins).
- Manual creates / CRM edits stamp `data_json.user_edited` and are never
  overwritten by the machine — including OT employees.
- Locked hisaab period is never written by the machine.
- Unmapped Empcode → reported back, nothing inserted.
"""
from __future__ import annotations

import logging
import re
import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta, time
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models_extra import Labour
from app.db.models_module_lists import LabourAttendance
from app.services.etimeoffice_client import ETimeOfficeError, credentials_configured, download_punch_data
from app.services.resource_service import apply_payload, set_write_actor

logger = logging.getLogger("etimeoffice.sync")

_DATE_FMTS = (
    "%d/%m/%Y %H:%M:%S",
    "%d/%m/%Y %H:%M",
    "%d/%m/%Y_%H:%M:%S",
    "%d/%m/%Y_%H:%M",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
)


def _norm_emp(code: Any) -> str:
    s = str(code or "").strip()
    if not s:
        return ""
    # Keep leading zeros for display keys, also expose zero-stripped key
    return s


def _emp_keys(code: Any) -> set[str]:
    s = _norm_emp(code)
    if not s:
        return set()
    keys = {s, s.lstrip("0") or "0", s.upper(), s.lower()}
    # also zero-pad common widths
    digits = re.sub(r"\D", "", s)
    if digits:
        keys.add(digits)
        keys.add(digits.lstrip("0") or "0")
        for w in (3, 4, 5):
            keys.add(digits.zfill(w))
    return {k for k in keys if k}


def _parse_punch_dt(raw: Any) -> Optional[datetime]:
    if raw is None:
        return None
    if isinstance(raw, datetime):
        return raw.replace(tzinfo=None)
    text = str(raw).strip()
    if not text or text in ("--:--", "-", "null"):
        return None
    text = text.replace("T", " ")
    for fmt in _DATE_FMTS:
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    # last resort: ISO
    try:
        return datetime.fromisoformat(text.replace("Z", ""))
    except ValueError:
        return None


def _format_range(d: date, *, end_of_day: bool = False) -> str:
    if end_of_day:
        return d.strftime("%d/%m/%Y") + "_23:59"
    return d.strftime("%d/%m/%Y") + "_00:00"


def _late_cutoff() -> time:
    raw = (settings.ETIMEOFFICE_LATE_AFTER or "10:00").strip()
    try:
        hh, mm = raw.split(":")[:2]
        return time(int(hh), int(mm))
    except Exception:  # noqa: BLE001
        return time(10, 0)


def _build_labour_index(db: Session) -> dict[str, Labour]:
    """Map emp-code variants → Labour row (active, not deleted)."""
    q = db.query(Labour)
    if hasattr(Labour, "deleted_at"):
        q = q.filter(Labour.deleted_at.is_(None))
    rows = q.all()
    index: dict[str, Labour] = {}
    for row in rows:
        status = str(getattr(row, "status", "") or "").lower()
        if status in ("deleted", "inactive"):
            continue
        codes: list[Any] = [getattr(row, "code", None)]
        extra = getattr(row, "data_json", None) or {}
        if isinstance(extra, dict):
            codes.extend(
                [
                    extra.get("etimeoffice_empcode"),
                    extra.get("empcode"),
                    extra.get("emp_code"),
                    extra.get("biometric_code"),
                ]
            )
        for c in codes:
            for key in _emp_keys(c):
                index.setdefault(key, row)
    return index


def _group_punches(punch_rows: list[dict[str, Any]]) -> dict[tuple[str, str], list[datetime]]:
    """(empcode, YYYY-MM-DD) → sorted punch datetimes."""
    grouped: dict[tuple[str, str], list[datetime]] = defaultdict(list)
    for row in punch_rows:
        if not isinstance(row, dict):
            continue
        emp = _norm_emp(row.get("Empcode") or row.get("EmpCode") or row.get("empcode"))
        if not emp:
            continue
        dt = _parse_punch_dt(
            row.get("PunchDate")
            or row.get("PunchTime")
            or row.get("punch_date")
            or row.get("DateTime")
        )
        if not dt:
            continue
        day = dt.strftime("%Y-%m-%d")
        grouped[(emp, day)].append(dt)
    for key in grouped:
        grouped[key].sort()
    return grouped


def _calc_status_hours(
    punches: list[datetime],
) -> tuple[str, float, float, str, str]:
    """Returns status, hours_worked, overtime, login_hhmmss, logout_hhmmss."""
    first = punches[0]
    last = punches[-1]
    login = first.strftime("%H:%M:%S")
    logout = last.strftime("%H:%M:%S") if len(punches) > 1 else ""

    if len(punches) == 1:
        # Single punch — present/late with standard day until further punches
        hours = float(settings.ETIMEOFFICE_STANDARD_HOURS or 9.0)
        status = "late" if first.time() > _late_cutoff() else "present"
        ot = 0.0
        return status, hours, ot, login, logout

    delta_h = max(0.0, (last - first).total_seconds() / 3600.0)
    std = float(settings.ETIMEOFFICE_STANDARD_HOURS or 9.0)
    hours = round(min(delta_h, std + 12), 2)  # cap absurd ranges
    ot = round(max(0.0, hours - std), 2)
    worked = round(min(hours, std), 2) if hours >= 0.5 else hours

    if hours < 4.0:
        status = "half_day"
        worked = round(hours, 2)
        ot = 0.0
    elif first.time() > _late_cutoff():
        status = "late"
        worked = hours if hours <= std else std
    else:
        status = "present"
        worked = hours if hours <= std else std

    return status, float(worked), float(ot), login, logout


def labour_overtime_enabled(labour: Labour) -> bool:
    extra = getattr(labour, "data_json", None) or {}
    if not isinstance(extra, dict):
        return False
    v = extra.get("overtime_enabled")
    if isinstance(v, str):
        return v.strip().lower() in ("1", "true", "yes", "on")
    return bool(v)


def _std_hours() -> float:
    return float(settings.ETIMEOFFICE_STANDARD_HOURS or 9.0)


def _hourly_rate(labour: Labour) -> float:
    rate = float(getattr(labour, "daily_rate", 0) or 0)
    std = _std_hours()
    return rate / std if std else 0.0


def _crm_default_mark(
    labour: Labour, machine_status: str, machine_hours: float, machine_ot: float, punch_count: int
) -> tuple[str, float, float, float, float]:
    """Map a machine day onto the CRM's manual-mark pattern.

    Returns (status, hours_worked, overtime_hours, payment_amount, short_hours).
    - Single punch (OUT missing) = standard day, full daily rate (both modes).
    - <4h span = half_day, daily_rate/2; for non-OT the missing hours (9 - span)
      also count in the short-hours meter.
    - Overtime tick ON (labour.data_json.overtime_enabled):
        hours = actual span (capped at 9), OT = span above 9,
        pay = (hours + OT) x hourly rate  (hourly = daily_rate / 9).
    - Overtime tick OFF (default):
        hours column shows the actual span (e.g. 7), OT always 0, but the day is
        COUNTED as 9h → pay = full daily_rate. short_hours = 9 - span accrues in
        the monthly meter (see _apply_short_hours_meter).
    - Machine 'late' is informational only (kept in notes) — it does not cut pay.
    """
    rate = float(getattr(labour, "daily_rate", 0) or 0)
    std = _std_hours()
    if punch_count < 2:
        return "present", std, 0.0, round(rate, 2), 0.0
    span = float(machine_hours or 0) + float(machine_ot or 0)
    if machine_status == "half_day" or (0 < span < 4.0):
        short = 0.0 if labour_overtime_enabled(labour) else round(max(std - span, 0.0), 2)
        return "half_day", round(span, 2), 0.0, round(rate / 2.0, 2), short
    if labour_overtime_enabled(labour):
        hours = round(min(span, std), 2)
        ot = round(max(span - std, 0.0), 2)
        pay = round((hours + ot) * _hourly_rate(labour), 2)
        return "present", hours, ot, pay, 0.0
    hours = round(min(span, std), 2)
    short = round(max(std - span, 0.0), 2)
    return "present", hours, 0.0, round(rate, 2), short


_SHORT_NOTE_RE = re.compile(r"\s*\|\s*Short hours[^|]*$")


def _month_key(day: str) -> str:
    return str(day or "")[:7]


def _is_machine_row(row: LabourAttendance) -> bool:
    extra = getattr(row, "data_json", None) or {}
    if isinstance(extra, dict) and str(extra.get("source") or "") == "etimeoffice":
        return True
    return str(row.notes or "").startswith("eTimeOffice sync Empcode=")


def _is_user_edited(row: LabourAttendance) -> bool:
    """True when a human created/edited the mark in CRM — machine must not touch it."""
    extra = getattr(row, "data_json", None) or {}
    if isinstance(extra, dict) and bool(extra.get("user_edited")):
        return True
    return False


def _row_punch_count(row: LabourAttendance) -> int:
    extra = getattr(row, "data_json", None) or {}
    if isinstance(extra, dict):
        try:
            return int(extra.get("punch_count") or 0)
        except (TypeError, ValueError):
            return 0
    return 0


def _row_logout_time(row: LabourAttendance) -> str:
    extra = getattr(row, "data_json", None) or {}
    if isinstance(extra, dict):
        return str(extra.get("logout_time") or "").strip()
    return ""


def _non_ot_needs_punch_refresh(row: LabourAttendance, punch_count: int, logout: str) -> bool:
    """Non-OT rows keep payment frozen, but IN/OUT must update when OUT arrives later."""
    if punch_count < 2:
        return False
    prev_count = _row_punch_count(row)
    prev_logout = _row_logout_time(row)
    if punch_count > prev_count:
        return True
    return not prev_logout and bool(logout)


_METER_LEAVE_STATUSES = ("leave", "sick")


def short_hours_of(row: Any) -> float:
    """Hours a NON-overtime employee's attendance row consumes from the monthly
    24h allowance (0 when it does not count):
    - machine present row with IN+OUT  → 9 - actual span (stored `short_hours`)
    - half_day (machine or manual)     → 9 - hours_worked
    - leave / sick (manual)            → 9 - hours_worked (normally a full 9h)
    Manual present rows, absent, holiday and single-punch days do not count."""
    std = _std_hours()
    extra = getattr(row, "data_json", None) or {}
    if not isinstance(extra, dict):
        extra = {}
    status = str(getattr(row, "status", "") or "")
    hours = float(getattr(row, "hours_worked", 0) or 0)
    if status == "present":
        if not _is_machine_row(row) or int(extra.get("punch_count") or 0) < 2:
            return 0.0
        return round(max(0.0, float(extra.get("short_hours") or 0.0)), 2)
    if status == "half_day" or status in _METER_LEAVE_STATUSES:
        return round(min(std, max(0.0, std - hours)), 2)
    return 0.0


def _apply_short_hours_meter(db: Session, labour: Labour, month: str) -> Optional[dict[str, Any]]:
    """Monthly 24h paid-leave meter for NON-overtime employees.

    Sums `short_hours_of()` over this labour's rows in `month` (machine short
    days + half days + leave). Hours above the allowance are deducted
    (x hourly rate) from the LAST machine present row of the month (fallback:
    last machine row, then last counted row).

    Only payment_amount, notes and data_json (base_payment /
    short_hours_deduction / short_hours_total) of that one row are touched.
    A previously applied deduction is reset first so re-runs move it to the
    new last day; if the user edited the deducted row's payment meanwhile, the
    edited amount is treated as the new base. Locked period is never touched.
    Runs after machine sync and after manual attendance create/edit/delete.
    """
    allowance = float(getattr(settings, "LABOUR_SHORT_HOURS_ALLOWANCE", 24.0) or 0.0)
    lock_before = str(getattr(settings, "LABOUR_LEDGER_LOCK_BEFORE", "") or "").strip()[:10]
    if lock_before and month < lock_before[:7]:
        return None

    q = db.query(LabourAttendance).filter(LabourAttendance.labour_id == labour.id)
    if hasattr(LabourAttendance, "deleted_at"):
        q = q.filter(LabourAttendance.deleted_at.is_(None))
    rows: list[LabourAttendance] = []
    for r in q.all():
        day = str(r.attendance_date or r.date or "")[:10]
        if _month_key(day) != month:
            continue
        if lock_before and day < lock_before:
            continue
        rows.append(r)
    if not rows:
        return None

    # 1) reset any earlier deduction in this month
    for r in rows:
        extra = dict(getattr(r, "data_json", None) or {})
        if "short_hours_deduction" in extra:
            prev_ded = float(extra.get("short_hours_deduction") or 0.0)
            prev_base = extra.get("base_payment")
            cur = float(r.payment_amount or 0.0)
            # user changed the deducted amount manually → keep their value as base
            if prev_base is None or abs(cur - (float(prev_base) - prev_ded)) > 0.01:
                base = round(cur + prev_ded, 2)
            else:
                base = float(prev_base)
            r.payment_amount = base
            extra["payment_amount"] = base
            for k in ("short_hours_deduction", "short_hours_total", "base_payment"):
                extra.pop(k, None)
            r.notes = _SHORT_NOTE_RE.sub("", str(r.notes or ""))
            extra["notes"] = r.notes
            r.data_json = extra
            if hasattr(r, "updated_at"):
                r.updated_at = datetime.utcnow()

    # 2) meter: machine short days + half days + leave
    counted = [(r, short_hours_of(r)) for r in rows]
    total_short = round(sum(h for _, h in counted), 2)
    excess = round(max(0.0, total_short - allowance), 2)
    deduction = round(excess * _hourly_rate(labour), 2)
    if deduction <= 0:
        return {"labour_id": labour.id, "name": labour.name, "month": month,
                "short_hours_total": total_short, "allowance": allowance, "deduction": 0.0}

    # 3) take it from the last machine present row of the month (so a half-day /
    #    single-punch row is not pushed negative); fallbacks if none exist
    def _day_of(r: LabourAttendance) -> str:
        return str(r.attendance_date or r.date or "")

    machine_rows = [r for r in rows if _is_machine_row(r)]
    machine_present = [r for r in machine_rows if str(r.status or "") == "present"]
    counted_rows = [r for r, h in counted if h > 0]
    pool = machine_present or machine_rows or counted_rows or rows
    target = max(pool, key=_day_of)
    extra = dict(getattr(target, "data_json", None) or {})
    base = float(target.payment_amount or 0.0)
    extra["base_payment"] = base
    extra["short_hours_total"] = total_short
    extra["short_hours_deduction"] = deduction
    target.payment_amount = round(base - deduction, 2)
    extra["payment_amount"] = target.payment_amount
    target.notes = f"{_SHORT_NOTE_RE.sub('', str(target.notes or ''))} | Short hours {excess:.2f}h over {allowance:g}h: -{deduction:.2f}"
    extra["notes"] = target.notes
    target.data_json = extra
    if hasattr(target, "updated_at"):
        target.updated_at = datetime.utcnow()
    return {"labour_id": labour.id, "name": labour.name, "month": month,
            "short_hours_total": total_short, "allowance": allowance,
            "deduction": deduction, "date": str(target.attendance_date or target.date or "")[:10]}


def settle_short_hours_for_attendance(db: Session, labour_id: Any, day: Any) -> Optional[dict[str, Any]]:
    """Re-run the monthly meter for one (labour, month) after a manual attendance
    write (create / edit / delete). No-op for overtime employees, unknown labour
    or an empty day. Caller commits."""
    month = _month_key(str(day or "")[:10])
    if not labour_id or len(month) != 7:
        return None
    labour = db.get(Labour, str(labour_id))
    if not labour or labour_overtime_enabled(labour):
        return None
    return _apply_short_hours_meter(db, labour, month)


def _find_existing(db: Session, labour_id: str, day: str) -> Optional[LabourAttendance]:
    q = db.query(LabourAttendance).filter(LabourAttendance.labour_id == labour_id)
    if hasattr(LabourAttendance, "deleted_at"):
        q = q.filter(LabourAttendance.deleted_at.is_(None))
    rows = q.filter(
        (LabourAttendance.attendance_date == day) | (LabourAttendance.date == day)
    ).all()
    if rows:
        return rows[0]
    all_for = q.limit(500).all()
    for r in all_for:
        d1 = str(getattr(r, "attendance_date", None) or "")[:10]
        d2 = str(getattr(r, "date", None) or "")[:10]
        if d1 == day or d2 == day:
            return r
    return None


def sync_punches(
    db: Session,
    *,
    from_date: Optional[date] = None,
    to_date: Optional[date] = None,
    emp_code: str = "ALL",
    actor_user_id: Optional[str] = None,
) -> dict[str, Any]:
    if not settings.ETIMEOFFICE_ENABLED:
        raise ETimeOfficeError("eTimeOffice sync is disabled (ETIMEOFFICE_ENABLED=false)")
    if not credentials_configured():
        raise ETimeOfficeError("eTimeOffice credentials missing")

    today = date.today()
    lookback = max(1, int(settings.ETIMEOFFICE_LOOKBACK_DAYS or 7))
    start = from_date or (today - timedelta(days=lookback))
    end = to_date or today
    if end < start:
        start, end = end, start

    raw = download_punch_data(
        from_date=_format_range(start, end_of_day=False),
        to_date=_format_range(end, end_of_day=True),
        emp_code=emp_code or "ALL",
    )
    punch_list = raw.get("PunchData") or raw.get("punchData") or []
    if not isinstance(punch_list, list):
        punch_list = []

    grouped = _group_punches(punch_list)
    labour_index = _build_labour_index(db)

    if actor_user_id:
        set_write_actor(actor_user_id)

    created = 0
    updated = 0
    skipped_unmapped = 0
    skipped_locked = 0
    lock_before = str(getattr(settings, "LABOUR_LEDGER_LOCK_BEFORE", "") or "").strip()[:10]
    unmapped_codes: set[str] = set()
    unmapped_names: dict[str, str] = {}
    # emp → display name from last punch row
    emp_names: dict[str, str] = {}
    for row in punch_list:
        if isinstance(row, dict):
            e = _norm_emp(row.get("Empcode") or row.get("EmpCode") or row.get("empcode"))
            n = str(row.get("Name") or row.get("name") or "").strip()
            if e and n:
                emp_names[e] = n
    details: list[dict[str, Any]] = []
    meter_targets: set[tuple[str, str]] = set()

    skipped_existing = 0

    for (emp, day), punches in grouped.items():
        labour = None
        for key in _emp_keys(emp):
            labour = labour_index.get(key)
            if labour:
                break
        if not labour:
            skipped_unmapped += 1
            unmapped_codes.add(emp)
            if emp in emp_names:
                unmapped_names[emp] = emp_names[emp]
            continue

        # Locked hisaab period (offline copy) — machine never writes there.
        if lock_before and day < lock_before:
            skipped_locked += 1
            continue

        existing = _find_existing(db, labour.id, day)
        m_status, m_hours, m_ot, login, logout = _calc_status_hours(punches)
        status, hours, ot_hours, payment, short_hours = _crm_default_mark(
            labour, m_status, m_hours, m_ot, len(punches)
        )
        ot_enabled = labour_overtime_enabled(labour)
        if not ot_enabled:
            meter_targets.add((labour.id, _month_key(day)))
        note_bits = [f"eTimeOffice sync Empcode={emp}"]
        if login:
            note_bits.append(f"IN {login}")
        if logout:
            note_bits.append(f"OUT {logout}")
        if m_status == "late":
            note_bits.append("Late")
        notes = " | ".join(note_bits)

        # Mark follows CRM manual defaults (present = daily rate, half_day = half rate);
        # overtime-tick employees are paid (hours + OT) x hourly instead.
        payload = {
            "labour_id": labour.id,
            "labourId": labour.id,
            "date": day,
            "attendance_date": day,
            "status": status,
            "hours_worked": hours,
            "overtime_hours": ot_hours,
            "payment_amount": payment,
            "notes": notes,
            "source": "etimeoffice",
            "etimeoffice_empcode": emp,
            "machine_status": m_status,
            "machine_hours": m_hours,
            "login_time": login,
            "logout_time": logout,
            "punch_count": len(punches),
            "overtime_enabled": ot_enabled,
            "short_hours": short_hours,
            "user_edited": False,
        }

        if existing:
            # Manual create / CRM edit → never touch.
            if _is_user_edited(existing) or not _is_machine_row(existing):
                skipped_existing += 1
                details.append(
                    {
                        "action": "skipped_existing",
                        "labour_id": labour.id,
                        "name": labour.name,
                        "date": day,
                    }
                )
                continue

            punch_n = len(punches)
            if ot_enabled:
                # OT machine rows (no user_edited) are re-priced from latest punches.
                apply_payload(LabourAttendance, existing, payload, is_create=False)
                if hasattr(existing, "updated_at"):
                    existing.updated_at = datetime.utcnow()
                updated += 1
                details.append(
                    {
                        "action": "updated_ot",
                        "labour_id": labour.id,
                        "name": labour.name,
                        "date": day,
                        "status": status,
                        "hours_worked": hours,
                        "overtime_hours": ot_hours,
                        "payment_amount": payment,
                    }
                )
                continue

            # Non-OT: payment frozen (hisaab booked), but refresh IN/OUT when OUT
            # arrives after an earlier single-punch sync (common with auto-sync).
            if not _non_ot_needs_punch_refresh(existing, punch_n, logout):
                skipped_existing += 1
                details.append(
                    {
                        "action": "skipped_existing",
                        "labour_id": labour.id,
                        "name": labour.name,
                        "date": day,
                    }
                )
                continue

            frozen_pay = float(existing.payment_amount or payment or 0)
            refresh_payload = dict(payload)
            refresh_payload["payment_amount"] = frozen_pay
            apply_payload(LabourAttendance, existing, refresh_payload, is_create=False)
            if hasattr(existing, "updated_at"):
                existing.updated_at = datetime.utcnow()
            updated += 1
            details.append(
                {
                    "action": "updated_punch",
                    "labour_id": labour.id,
                    "name": labour.name,
                    "date": day,
                    "login_time": login,
                    "logout_time": logout,
                    "punch_count": punch_n,
                    "payment_amount": frozen_pay,
                }
            )
            continue

        row = LabourAttendance(id=str(uuid.uuid4()))
        apply_payload(LabourAttendance, row, payload, is_create=True)
        now = datetime.utcnow()
        if hasattr(row, "created_at") and not row.created_at:
            row.created_at = now
        if hasattr(row, "updated_at"):
            row.updated_at = now
        db.add(row)
        created += 1
        details.append({"action": "created", "labour_id": labour.id, "name": labour.name, "date": day, "status": status})

    # Flush new rows so the monthly meter sees them, then settle each touched
    # (non-OT labour, month) — deduction lands on that month's last machine row.
    db.flush()
    short_hours_deductions: list[dict[str, Any]] = []
    labours_by_id = {l.id: l for l in labour_index.values()}
    for labour_id, month in sorted(meter_targets):
        lab = labours_by_id.get(labour_id)
        if not lab:
            continue
        res = _apply_short_hours_meter(db, lab, month)
        if res and res.get("deduction"):
            short_hours_deductions.append(res)

    db.commit()

    return {
        "success": True,
        "from_date": start.isoformat(),
        "to_date": end.isoformat(),
        "punches_received": len(punch_list),
        "days_grouped": len(grouped),
        "created": created,
        "updated": updated,
        "skipped_existing": skipped_existing,
        "skipped_locked": skipped_locked,
        "lock_before": lock_before or None,
        "skipped_unmapped": skipped_unmapped,
        "unmapped_empcodes": sorted(unmapped_codes),
        "unmapped": [
            {"empcode": c, "name": unmapped_names.get(c) or emp_names.get(c) or ""}
            for c in sorted(unmapped_codes)
        ],
        "short_hours_deductions": short_hours_deductions,
        "details": details[:100],
        "msg": raw.get("Msg") or "Success",
    }


def test_connection(*, emp_code: str = "ALL") -> dict[str, Any]:
    today = date.today()
    raw = download_punch_data(
        from_date=_format_range(today - timedelta(days=1)),
        to_date=_format_range(today, end_of_day=True),
        emp_code=emp_code or "ALL",
    )
    punches = raw.get("PunchData") or []
    sample = punches[:5] if isinstance(punches, list) else []
    return {
        "success": True,
        "msg": raw.get("Msg") or "OK",
        "error_flag": raw.get("Error"),
        "punch_count": len(punches) if isinstance(punches, list) else 0,
        "sample": sample,
        "corp_id": (settings.ETIMEOFFICE_CORP_ID or "").strip(),
        "username": (settings.ETIMEOFFICE_USERNAME or "").strip(),
        "configured": credentials_configured(),
        "enabled": bool(settings.ETIMEOFFICE_ENABLED),
    }
