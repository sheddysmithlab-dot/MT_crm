"""Generic CRUD helpers for CRM resources."""
from __future__ import annotations

import json
import re
import uuid
from contextvars import ContextVar
from datetime import date as date_cls
from datetime import datetime
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.db.registry import RESOURCE_MODELS, SEARCH_FIELDS
from app.services.account_period_lock import assert_account_period_unlocked


_SKIP_FILE_OFFLOAD = frozenset({"file_vault", "estimate_pdfs", "bug_reports"})
_actor_user_id: ContextVar[Optional[str]] = ContextVar("actor_user_id", default=None)


def set_write_actor(user_id: Optional[str]) -> None:
    """Call from authenticated route handlers before create/update/delete."""
    _actor_user_id.set(str(user_id) if user_id else None)


def _notify(resource: str, operation: str, record_id: str, row: Any = None) -> None:
    try:
        from app.core.ws_manager import publish_event

        updated_at = None
        if row is not None:
            raw = getattr(row, "updated_at", None)
            if raw is not None:
                updated_at = raw.isoformat() if hasattr(raw, "isoformat") else str(raw)
        publish_event(
            resource,
            operation,
            str(record_id),
            actor_user_id=_actor_user_id.get(),
            updated_at=updated_at,
        )
    except Exception:  # noqa: BLE001
        pass


def _offload_files(db: Session, resource: str, record_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Move image/PDF/voice bytes out of JSON into the shared file vault."""
    if resource == "bug_reports":
        try:
            from app.services.file_vault import offload_bug_screenshot

            return offload_bug_screenshot(db, payload, owner_id=str(record_id))
        except Exception:  # noqa: BLE001
            return payload
    if resource in _SKIP_FILE_OFFLOAD:
        return payload
    try:
        from app.services.file_vault import offload_payload_files

        return offload_payload_files(db, payload, owner_table=resource, owner_id=str(record_id))
    except Exception:  # noqa: BLE001
        return payload

# UI / IndexedDB mix snake_case + camelCase — keep both keys populated so list columns are not blank.
FIELD_ALIASES: tuple[tuple[str, str], ...] = (
    ("party_name", "partyName"),
    ("vehicle_no", "vehicleNo"),
    ("customer_id", "customerId"),
    ("customer_name", "customerName"),
    ("vehicle_model", "vehicleModel"),
    ("vehicle_type", "vehicleType"),
    ("km_reading", "kmReading"),
    ("estimate_no", "estimateNo"),
    ("invoice_no", "invoiceNo"),
    ("job_no", "jobNo"),
    ("challan_no", "challanNo"),
    ("receipt_no", "receiptNo"),
    ("total_amount", "totalAmount"),
    ("grand_total", "grandTotal"),
    ("final_settled_amount", "finalSettledAmount"),
    ("paid_amount", "paidAmount"),
    ("payment_received", "paymentReceived"),
    ("payment_mode", "paymentMode"),
    ("owner_name", "ownerName"),
    ("assigned_manager_name", "assignedManagerName"),
    ("assigned_manager_phone", "assignedManagerPhone"),
    ("assigned_manager_id", "assignedManagerId"),
    ("contact_no", "contactNo"),
)

# Typed column default 0 / NULL must not wipe a real value stored only in data_json
_MONEY_PREFER_NONEMPTY = frozenset(
    {
        "final_settled_amount",
        "finalSettledAmount",
        "total",
        "total_amount",
        "totalAmount",
        "grand_total",
        "grandTotal",
        "payment_received",
        "paymentReceived",
        "due_amount",
        "balance_due",
        "amount",
        "debit",
        "credit",
        "debit_amount",
        "credit_amount",
    }
)

# Ledger UIs read debit_amount/credit_amount; older writers used debit/credit
_LEDGER_AMOUNT_PAIRS: tuple[tuple[str, str], ...] = (
    ("debit_amount", "debit"),
    ("credit_amount", "credit"),
)

_IDENTITY_PREFER_NONEMPTY = frozenset(
    {
        "party_name",
        "partyName",
        "customer_name",
        "customerName",
        "phone",
        "contact_no",
        "contactNo",
        "vehicle_no",
        "vehicleNo",
        "owner_name",
        "ownerName",
        "wheeler",
        "work",
        "particulars",
        "category",
        "notes",
        "reference_type",
        "reference_no",
        "entry_type",
        "payment_mode",
    }
)


def _as_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _is_blank(value: Any) -> bool:
    return value is None or value == ""


def get_model(resource: str):
    model = RESOURCE_MODELS.get(resource)
    if not model:
        raise HTTPException(status_code=404, detail=f"Unknown resource '{resource}'")
    return model


# ─── Employee hisaab lock (offline copy, read-only period) ────────────────────

_LOCK_DATE_FIELDS = {
    "labour_attendance": ("attendance_date", "date"),
    "labour_ledger_entries": ("entry_date", "date"),
    "vouchers": ("voucher_date", "date"),
}


def labour_lock_before() -> str:
    from app.core.config import settings

    return str(getattr(settings, "LABOUR_LEDGER_LOCK_BEFORE", "") or "").strip()[:10]


def _lock_day(source: Any, fields: tuple[str, ...]) -> str:
    for f in fields:
        v = source.get(f) if isinstance(source, dict) else getattr(source, f, None)
        if v not in (None, ""):
            return str(v).strip()[:10]
    return ""


def _is_labour_voucher(source: Any) -> bool:
    pt = source.get("payee_type") if isinstance(source, dict) else getattr(source, "payee_type", None)
    return str(pt or "").strip().lower() == "labour"


def assert_labour_period_unlocked(resource: str, *sources: Any) -> None:
    """Raise 423 when any of `sources` (row or payload) for a labour-hisaab resource
    falls in the locked period. Vouchers are only checked when payee_type == labour.
    Manual CRM writes are only blocked when LABOUR_LEDGER_LOCK_MANUAL is on
    (default off: the cut-off only stops machine sync / merge)."""
    from app.core.config import settings

    if not bool(getattr(settings, "LABOUR_LEDGER_LOCK_MANUAL", False)):
        return
    fields = _LOCK_DATE_FIELDS.get(resource)
    lock = labour_lock_before()
    if not fields or not lock:
        return
    present = [s for s in sources if s is not None]
    if resource == "vouchers" and not any(_is_labour_voucher(s) for s in present):
        return
    for src in present:
        day = _lock_day(src, fields)
        if day and day < lock:
            raise HTTPException(
                status_code=423,
                detail=f"Employee hisaab before {lock} is locked (copied from offline CRM). Date {day} cannot be changed.",
            )


# ─── Labour Emp Code = machine unique id (attendance follows the code) ─────────

def _norm_empcode(code: Any) -> str:
    """Canonical Emp Code key: digits with leading zeros stripped ('0007' == '7'),
    otherwise the upper-cased trimmed text."""
    s = str(code or "").strip()
    if not s:
        return ""
    digits = re.sub(r"\D", "", s)
    if digits and digits == re.sub(r"\s", "", s):
        return digits.lstrip("0") or "0"
    return s.upper()


def _labour_empcode(source: Any) -> str:
    v = source.get("code") if isinstance(source, dict) else getattr(source, "code", None)
    return _norm_empcode(v)


def assert_labour_empcode_unique(db: Session, resource: str, record_id: str | None, payload: dict[str, Any]) -> None:
    """409 when another active labour already uses the same Emp Code."""
    if resource != "labour" or not isinstance(payload, dict) or "code" not in payload:
        return
    key = _norm_empcode(payload.get("code"))
    if not key:
        return
    from app.db.models_extra import Labour

    q = db.query(Labour).filter(Labour.code.isnot(None))
    if hasattr(Labour, "deleted_at"):
        q = q.filter(Labour.deleted_at.is_(None))
    for other in q.all():
        if record_id and other.id == record_id:
            continue
        if str(getattr(other, "status", "") or "").lower() in ("deleted", "inactive"):
            continue
        if _norm_empcode(other.code) == key:
            raise HTTPException(
                status_code=409,
                detail=f"Emp Code {str(payload.get('code')).strip()} already assigned to {other.name or other.id}",
            )


def relink_attendance_by_empcode(db: Session, labour_id: str, code: Any) -> int:
    """Point every machine attendance row tagged with this Emp Code at `labour_id`.

    Lets attendance survive an employee being deleted/re-created with a new id:
    whoever holds the Emp Code owns the machine marks. Locked period rows are
    left untouched. Returns number of rows re-linked (caller commits)."""
    key = _norm_empcode(code)
    if not key or not labour_id:
        return 0
    from app.db.models_module_lists import LabourAttendance

    lock = labour_lock_before()
    q = db.query(LabourAttendance).filter(LabourAttendance.labour_id != labour_id)
    if hasattr(LabourAttendance, "deleted_at"):
        q = q.filter(LabourAttendance.deleted_at.is_(None))
    q = q.filter(LabourAttendance.notes.like("eTimeOffice sync Empcode=%"))
    moved = 0
    for row in q.all():
        extra = getattr(row, "data_json", None) or {}
        tagged = extra.get("etimeoffice_empcode") if isinstance(extra, dict) else None
        if not tagged:
            m = re.match(r"eTimeOffice sync Empcode=([^\s|]+)", str(row.notes or ""))
            tagged = m.group(1) if m else None
        if _norm_empcode(tagged) != key:
            continue
        day = _lock_day(row, _LOCK_DATE_FIELDS["labour_attendance"])
        if lock and day and day < lock:
            continue
        row.labour_id = labour_id
        if hasattr(row, "labourId"):
            row.labourId = labour_id
        if isinstance(extra, dict):
            new_extra = dict(extra)
            new_extra["labour_id"] = labour_id
            new_extra["labourId"] = labour_id
            new_extra["relinked_from"] = extra.get("labour_id")
            row.data_json = new_extra
        if hasattr(row, "updated_at"):
            row.updated_at = datetime.utcnow()
        moved += 1
    return moved


def _relink_after_labour_write(db: Session, resource: str, row: Any, old_code: Any) -> int:
    """After a labour create/update: if Emp Code was set or changed, pull its machine
    attendance over. Commits separately so a relink failure never loses the save."""
    if resource != "labour":
        return 0
    new_key = _norm_empcode(getattr(row, "code", None))
    if not new_key or new_key == _norm_empcode(old_code):
        return 0
    try:
        moved = relink_attendance_by_empcode(db, row.id, row.code)
        if moved:
            db.commit()
            from app.core.cache import invalidate_on_resource_write

            invalidate_on_resource_write("labour_attendance")
        return moved
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[resource_service] empcode relink failed for labour {row.id}: {exc}")
        return 0


# ─── Manual attendance writes (machine must never overwrite) ──────────────────

def _stamp_attendance_user_edited(
    resource: str, payload: dict[str, Any], existing: Any = None
) -> dict[str, Any]:
    """CRM create/edit of labour_attendance → mark user_edited so eTimeOffice
    sync leaves the row alone (OT machine re-price skips these). Sync itself
    writes rows directly and sets source=etimeoffice / user_edited=False.

    Also merges prior data_json keys the UI did not resend (source, login_time,
    punch_count, …) so a Save on a machine row doesn't strip machine metadata.
    """
    if resource != "labour_attendance":
        return payload
    if str(payload.get("source") or "") == "etimeoffice" and not payload.get("user_edited"):
        # Defensive: never stamp machine-origin payloads that somehow land here.
        return payload
    out = dict(payload or {})
    prev = getattr(existing, "data_json", None) if existing is not None else None
    if isinstance(prev, dict):
        for key, value in prev.items():
            if key not in out:
                out[key] = value
    nested = out.get("data_json")
    if isinstance(nested, dict):
        out["data_json"] = {**nested, "user_edited": True}
    out["user_edited"] = True
    return out


# ─── Short-hours meter after manual attendance writes ─────────────────────────

def _att_key(source: Any) -> tuple[str, str]:
    """(labour_id, YYYY-MM-DD) of an attendance row / payload."""
    if source is None:
        return ("", "")
    if isinstance(source, dict):
        lid = source.get("labour_id") or source.get("labourId")
    else:
        lid = getattr(source, "labour_id", None) or getattr(source, "labourId", None)
    return (str(lid or ""), _lock_day(source, _LOCK_DATE_FIELDS["labour_attendance"]))


def _settle_attendance_meter(db: Session, resource: str, *sources: Any) -> None:
    """Non-OT employees: leave / half-day / machine short hours share one monthly
    24h allowance, so a manual attendance change must re-settle that month's
    deduction. Commits separately; failures never undo the user's save."""
    if resource != "labour_attendance":
        return
    keys = {k for k in (_att_key(s) for s in sources) if k[0] and k[1]}
    if not keys:
        return
    try:
        from app.services.etimeoffice_sync import settle_short_hours_for_attendance

        touched = False
        for lid, day in sorted(keys):
            if settle_short_hours_for_attendance(db, lid, day) is not None:
                touched = True
        if touched:
            db.commit()
            from app.core.cache import invalidate_on_resource_write

            invalidate_on_resource_write("labour_attendance")
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[resource_service] short-hours meter failed: {exc}")


def _money_differs(new: Any, old: Any) -> bool:
    if _is_blank(new) and _is_blank(old):
        return False
    nf, of = _as_float(new), _as_float(old)
    if nf is None or of is None:
        return not _is_blank(new) or not _is_blank(old)
    return abs(nf - of) > 0.009


def _reconcile_ledger_amounts(model_cls, row, payload: dict[str, Any]) -> dict[str, Any]:
    """A ledger edit often changes only `debit`/`credit`. The saved row still has the
    old `debit_amount`/`credit_amount`, and mirroring then copies that stale figure
    back over the edit. Keep the side that actually changed, on both columns.
    """
    allowed = {c.name for c in model_cls.__table__.columns}
    data = dict(payload or {})
    for primary, alt in _LEDGER_AMOUNT_PAIRS:
        if primary not in allowed and alt not in allowed:
            continue
        if primary not in data and alt not in data:
            continue
        stored = _prefer_money(getattr(row, primary, None), getattr(row, alt, None))
        primary_changed = primary in data and _money_differs(data.get(primary), stored)
        alt_changed = alt in data and _money_differs(data.get(alt), stored)
        if primary_changed and not alt_changed:
            data[primary] = data[alt] = data.get(primary)
        elif alt_changed and not primary_changed:
            data[primary] = data[alt] = data.get(alt)
    return data


def _prefer_money(a: Any, b: Any) -> Any:
    """Pick the more useful money value (prefer non-zero / non-blank)."""
    if _is_blank(a) and not _is_blank(b):
        return b
    if _is_blank(b) and not _is_blank(a):
        return a
    an = _as_float(a)
    bn = _as_float(b)
    if an is not None and an == 0 and bn is not None and bn != 0:
        return b
    if bn is not None and bn == 0 and an is not None and an != 0:
        return a
    if a is not None:
        return a
    return b


def _mirror_aliases(data: dict[str, Any]) -> dict[str, Any]:
    out = dict(data)
    for snake, camel in FIELD_ALIASES:
        snake_val = out.get(snake)
        camel_val = out.get(camel)
        if snake_val is None and camel_val is not None:
            out[snake] = camel_val
        elif camel_val is None and snake_val is not None:
            out[camel] = snake_val
    # Keep debit↔debit_amount and credit↔credit_amount in sync for ledger rows.
    # When both are non-zero and disagree, debit/credit is the last edit; the
    # *_amount column was often left on the previous figure.
    for primary, alt in _LEDGER_AMOUNT_PAIRS:
        primary_n = _as_float(out.get(primary))
        alt_n = _as_float(out.get(alt))
        if (
            primary_n is not None
            and alt_n is not None
            and primary_n != 0
            and alt_n != 0
            and abs(primary_n - alt_n) > 0.009
        ):
            chosen = out.get(alt)
        else:
            chosen = _prefer_money(out.get(primary), out.get(alt))
        if chosen is not None and not _is_blank(chosen):
            out[primary] = chosen
            out[alt] = chosen
        elif primary in out or alt in out:
            # Explicit zero should still mirror both keys
            val = 0 if (out.get(primary) == 0 or out.get(alt) == 0) else chosen
            if val is not None:
                out[primary] = val
                out[alt] = val
    # Invoice / challan writers often send `total` / `grand_total` without total_amount
    # (ChalanStep, WhatsApp, dataFlow). MySQL total_amount DEFAULT 0 would otherwise stick.
    for src in ("total", "grand_total", "grandTotal", "final_settled_amount", "finalSettledAmount"):
        if src not in out:
            continue
        src_n = _as_float(out.get(src))
        ta_n = _as_float(out.get("total_amount"))
        if src_n is not None and src_n > 0 and (ta_n is None or ta_n == 0):
            out["total_amount"] = src_n
            out["totalAmount"] = src_n
            break
    ta_n = _as_float(out.get("total_amount"))
    tot_n = _as_float(out.get("total"))
    if ta_n is not None and ta_n > 0 and (tot_n is None or tot_n == 0):
        out["total"] = ta_n
    fs_n = _as_float(out.get("final_settled_amount"))
    ta_n = _as_float(out.get("total_amount"))
    if ta_n is not None and ta_n > 0 and (fs_n is None or fs_n == 0):
        out["final_settled_amount"] = ta_n
        out["finalSettledAmount"] = ta_n
    return out


def row_to_dict(row: Any) -> dict[str, Any]:
    data: dict[str, Any] = {}
    for col in row.__table__.columns:
        val = getattr(row, col.name)
        if isinstance(val, datetime):
            # Date-only fields must stay YYYY-MM-DD so UI includes() matches
            if (
                col.name.endswith("_date")
                or col.name in ("date", "week_start", "week_end")
            ) and val.hour == 0 and val.minute == 0 and val.second == 0 and val.microsecond == 0:
                data[col.name] = val.date().isoformat()
            else:
                data[col.name] = val.isoformat()
        elif isinstance(val, date_cls):
            data[col.name] = val.isoformat()
        elif hasattr(val, "__float__") and not isinstance(val, bool):
            try:
                data[col.name] = float(val)
            except Exception:  # noqa: BLE001
                data[col.name] = val
        else:
            data[col.name] = _maybe_json_load(val)
    # Prefer merged view: data_json overlay with columns winning on conflicts for ids/timestamps
    extra = data.pop("data_json", None) or {}
    extra = _maybe_json_load(extra)
    if isinstance(extra, dict):
        # Also decode nested JSON strings inside extra
        extra = {k: _maybe_json_load(v) for k, v in extra.items()}
        merged = dict(extra)
        for k, v in data.items():
            if v is None:
                continue
            if k in _MONEY_PREFER_NONEMPTY:
                col_n = _as_float(v)
                extra_n = _as_float(extra.get(k))
                # Column default 0 must not hide a positive amount kept in data_json
                if col_n is not None and col_n == 0 and extra_n is not None and extra_n > 0:
                    continue
            if k in _IDENTITY_PREFER_NONEMPTY:
                # Empty / whitespace typed column must not wipe text from data_json
                if _is_blank(v) or (isinstance(v, str) and not str(v).strip()):
                    if not _is_blank(extra.get(k)):
                        continue
            merged[k] = v
        return _mirror_aliases(merged)
    return _mirror_aliases(data)


def _parse_dt(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00").replace("+00:00", ""))
    except ValueError:
        return None


def _sql_bindable(value: Any) -> Any:
    """PyMySQL cannot bind raw dict/list — JSON-encode nested values (TEXT columns)."""
    if isinstance(value, (dict, list)):
        return json.dumps(value, default=str, ensure_ascii=False)
    return value


def _maybe_json_load(value: Any) -> Any:
    if isinstance(value, str) and value[:1] in "{[":
        try:
            return json.loads(value)
        except Exception:  # noqa: BLE001
            return value
    return value


def _deep_json_load(value: Any, *, depth: int = 4) -> Any:
    """Unwrap Gemini/MCP double-encoded JSON strings → Python objects."""
    cur = value
    for _ in range(max(1, depth)):
        if isinstance(cur, (bytes, bytearray)):
            try:
                cur = cur.decode("utf-8")
            except Exception:  # noqa: BLE001
                return cur
        if isinstance(cur, str):
            text = cur.strip()
            if text[:1] not in "{[":
                return cur
            try:
                cur = json.loads(text)
                continue
            except Exception:  # noqa: BLE001
                return cur
        return cur
    return cur


def _column_is_json(col) -> bool:
    if col is None:
        return False
    return "JSON" in str(col.type).upper()


def _bind_column_value(col, value: Any) -> Any:
    """Bind list/dict correctly for JSON vs TEXT columns (avoid double-encode)."""
    parsed = _deep_json_load(value)
    if isinstance(parsed, (dict, list)):
        # SQLAlchemy JSON columns must receive Python objects — dumping first
        # stores a JSON *string* and the UI cannot edit jobsheet line items.
        if _column_is_json(col):
            return parsed
        return _sql_bindable(parsed)
    return parsed


# Large / nested fields — also write typed columns when present (do not only stash in data_json)
BLOB_FIELD_KEYS = frozenset(
    {
        "items",
        "findings",
        "images",
        "vehicles",
        "documents",
        "extra_work",
        "extraWork",
        "inspection_items",
        "inspectionItems",
        "line_items",
        "lineItems",
        "permissions",
        "pageAccess",
        "page_access",
        "data",
        "meta",
        "metadata",
    }
)

# Dropped from list responses when fields=summary (detail GET unchanged)
SUMMARY_DROP_KEYS = frozenset(
    {
        "items",
        "findings",
        "images",
        "vehicles",
        "documents",
        "extra_work",
        "extraWork",
        "line_items",
        "lineItems",
        "permissions",
        "pageAccess",
        "page_access",
        "data",
        "meta",
        "metadata",
        "preferences",
        "avatar",
        "screenshot",
    }
)


def slim_row(data: dict[str, Any]) -> dict[str, Any]:
    """Remove heavy nested blobs for list/hydrate payloads."""
    out = {}
    for k, v in data.items():
        if k in SUMMARY_DROP_KEYS:
            # Bug screenshots are vault URLs, not image bytes. Keep the short link in lists.
            if k == "screenshot" and isinstance(v, str) and v.startswith("/api/") and len(v) < 400:
                out[k] = v
            continue
        if k == "data_json" and isinstance(v, dict):
            nested = {nk: nv for nk, nv in v.items() if nk not in SUMMARY_DROP_KEYS}
            if nested:
                out["data_json"] = nested
            continue
        out[k] = v
    return out


def list_rows(
    db: Session,
    resource: str,
    *,
    q: str | None = None,
    status: str | None = None,
    skip: int = 0,
    limit: int = 100,
    fields: str | None = None,
    customer_id: str | None = None,
) -> list[dict[str, Any]]:
    from sqlalchemy import or_

    model = get_model(resource)
    query = db.query(model)
    if hasattr(model, "deleted_at"):
        query = query.filter(model.deleted_at.is_(None))
    if status and hasattr(model, "status"):
        query = query.filter(model.status == status)
    cid = (customer_id or "").strip()
    if cid:
        id_clauses = []
        if hasattr(model, "customer_id"):
            id_clauses.append(model.customer_id == cid)
        if hasattr(model, "customerId"):
            id_clauses.append(model.customerId == cid)
        if id_clauses:
            query = query.filter(or_(*id_clauses))
    if q:
        like = f"%{q}%"
        fields_search = SEARCH_FIELDS.get(resource, [])
        clauses = []
        for field in fields_search:
            col = getattr(model, field, None)
            if col is not None:
                clauses.append(col.like(like))
        if clauses:
            query = query.filter(or_(*clauses))
    order_col = getattr(model, "updated_at", None) or getattr(model, "created_at", None)
    if order_col is not None:
        query = query.order_by(order_col.desc())
    rows = query.offset(skip).limit(limit).all()
    result = [row_to_dict(r) for r in rows]
    if (fields or "").strip().lower() in ("summary", "slim", "list"):
        result = [slim_row(r) for r in result]
    return result


def apply_payload(model_cls, row, payload: dict[str, Any], *, is_create: bool = False) -> None:
    allowed = {c.name for c in model_cls.__table__.columns}
    data = _mirror_aliases(dict(payload or {}))
    now = datetime.utcnow()

    # Build document for data_json (full UI payload)
    doc = dict(data)
    nested = doc.pop("data_json", None)
    nested = _deep_json_load(nested)
    if isinstance(nested, dict):
        doc = {**nested, **doc}

    if "data_json" in allowed:
        dj_col = model_cls.__table__.columns.get("data_json")
        row.data_json = _bind_column_value(dj_col, doc)

    for key, value in data.items():
        if key not in allowed or key in ("data_json", "id"):
            continue
        if key in ("created_at",) and not is_create:
            continue
        col = model_cls.__table__.columns.get(key)
        # Nested blobs: ALWAYS write typed column when it exists. Previously we
        # skipped column writes whenever data_json was mapped — Hostinger tables
        # often have items/inspection_items/extra_work but NO data_json, so job
        # sheet assignments were dropped and vendor/labour ledgers never filled.
        if key in BLOB_FIELD_KEYS or isinstance(value, (list, dict)) or (
            isinstance(value, str) and value.strip()[:1] in "{["
        ):
            if key in allowed:
                try:
                    setattr(row, key, _bind_column_value(col, value))
                except Exception:  # noqa: BLE001
                    pass
            continue
        if col is not None and str(col.type).startswith("DATETIME"):
            setattr(row, key, _parse_dt(value))
        elif (
            col is not None
            and "DATE" in str(col.type).upper()
            and "DATETIME" not in str(col.type).upper()
            and "TIMESTAMP" not in str(col.type).upper()
        ):
            if value is None or value == "":
                setattr(row, key, None)
            else:
                setattr(row, key, str(value)[:10])
        else:
            # The payload is the last edit, including a cleared name or an explicit 0.
            # Keys the caller did not send are simply not in this loop.
            try:
                setattr(row, key, _bind_column_value(col, value))
            except Exception:  # noqa: BLE001
                pass

    if is_create and "created_at" in allowed:
        row.created_at = _parse_dt(data.get("created_at")) or now
    if "updated_at" in allowed:
        row.updated_at = _parse_dt(data.get("updated_at")) or now
    if "synced_from" in allowed and not getattr(row, "synced_from", None):
        row.synced_from = data.get("synced_from") or "server"


def get_row(db: Session, resource: str, record_id: str) -> dict[str, Any]:
    model = get_model(resource)
    row = db.get(model, record_id)
    if not row or (hasattr(row, "deleted_at") and row.deleted_at is not None):
        raise HTTPException(status_code=404, detail="Not found")
    return row_to_dict(row)


def _strip_json_columns(model_cls, row, payload: dict[str, Any]) -> None:
    """Move JSON/list fields into data_json only (Hostinger may miss JSON columns)."""
    allowed = {c.name for c in model_cls.__table__.columns}
    mirrored = _mirror_aliases(dict(payload or {}))
    blobs: dict[str, Any] = {}
    for key, value in list(mirrored.items()):
        if key in BLOB_FIELD_KEYS or isinstance(value, (list, dict)):
            blobs[key] = value
            if key in allowed and key != "data_json":
                try:
                    setattr(row, key, None)
                except Exception:  # noqa: BLE001
                    pass
    if "data_json" in allowed:
        doc = {}
        existing = _deep_json_load(getattr(row, "data_json", None) or {})
        if isinstance(existing, dict):
            doc.update(existing)
        doc.update(mirrored)
        doc.update(blobs)
        row.data_json = _bind_column_value(
            model_cls.__table__.columns.get("data_json"), doc
        )
    elif blobs:
        for key, value in blobs.items():
            if key in allowed:
                try:
                    setattr(
                        row,
                        key,
                        _bind_column_value(model_cls.__table__.columns.get(key), value),
                    )
                except Exception:  # noqa: BLE001
                    pass


# Job-sheet ledger credits: one live row per (job sheet, vendor/labour).
_JOB_SHEET_LEDGER_PARTY = {
    "vendor_ledger_entries": "vendor_id",
    "labour_ledger_entries": "labour_id",
}


def _norm_vehicle(value: Any) -> str:
    return re.sub(r"\s+", "", str(value or "")).upper()


def _payload_party_id(payload: dict[str, Any], party_field: str) -> str:
    alt = "vendorId" if party_field == "vendor_id" else "labourId"
    return str(payload.get(party_field) or payload.get(alt) or "").strip()


def _is_job_sheet_ledger_payload(payload: dict[str, Any]) -> bool:
    ref = str(
        payload.get("reference_type")
        or payload.get("ref_type")
        or payload.get("entry_type")
        or ""
    ).strip().lower()
    return ref == "job_sheet"


def _find_job_sheet_ledger_twin(
    db: Session, resource: str, payload: dict[str, Any]
) -> Any | None:
    """Find an active row that represents the same job-sheet credit (prevents doubles)."""
    party_field = _JOB_SHEET_LEDGER_PARTY.get(resource)
    if not party_field or not _is_job_sheet_ledger_payload(payload):
        return None
    party_id = _payload_party_id(payload, party_field)
    if not party_id:
        return None
    model = get_model(resource)
    q = db.query(model).filter(getattr(model, party_field) == party_id)
    if hasattr(model, "deleted_at"):
        q = q.filter(model.deleted_at.is_(None))

    ref_id = str(payload.get("reference_id") or "").strip()[:36]
    if ref_id:
        tagged = (
            q.filter(
                model.reference_type == "job_sheet",
                model.reference_id == ref_id,
            )
            .order_by(model.created_at.asc())
            .all()
        )
        if tagged:
            return tagged[0]

    entry_day = str(payload.get("entry_date") or payload.get("date") or "").strip()[:10]
    vehicle = _norm_vehicle(
        payload.get("vehicle_no")
        or payload.get("vehicleNo")
        or payload.get("reference_no")
    )
    if not entry_day or not vehicle:
        return None

    # Legacy Electron / Nov-7 restore: compound ids, often missing reference_id AND
    # job_sheet tags. Same vehicle+date untagged CREDIT is the twin; never steal a debit.
    candidates = q.all()
    legacy: list[Any] = []
    for row in candidates:
        row_ref = str(getattr(row, "reference_id", None) or "").strip()
        if row_ref and ref_id and row_ref != ref_id:
            continue  # belongs to another job sheet
        if row_ref and not ref_id:
            continue
        row_day = str(getattr(row, "entry_date", None) or getattr(row, "date", None) or "")[:10]
        row_veh = _norm_vehicle(
            getattr(row, "vehicle_no", None)
            or getattr(row, "vehicleNo", None)
            or getattr(row, "reference_no", None)
        )
        if row_day != entry_day or row_veh != vehicle:
            continue
        row_credit = round(
            float(getattr(row, "credit_amount", None) or getattr(row, "credit", None) or 0), 2
        )
        row_debit = round(
            float(getattr(row, "debit_amount", None) or getattr(row, "debit", None) or 0), 2
        )
        is_js = str(getattr(row, "reference_type", None) or "").lower() == "job_sheet" or str(
            getattr(row, "entry_type", None) or ""
        ).lower() == "job_sheet"
        untagged_credit = (not row_ref) and row_credit > 0 and row_debit == 0
        if is_js or untagged_credit:
            legacy.append(row)
    if not legacy:
        return None
    legacy.sort(key=lambda r: str(getattr(r, "created_at", "") or ""))
    return legacy[0]


def _norm_text(value: Any) -> str:
    return " ".join(str(value or "").lower().split())


def _payload_amount(payload: dict[str, Any], *keys: str) -> float:
    for key in keys:
        raw = payload.get(key)
        if raw in (None, ""):
            continue
        try:
            return round(float(raw), 2)
        except (TypeError, ValueError):
            continue
    return 0.0


def _texts_match(a: Any, b: Any) -> bool:
    x, y = _norm_text(a), _norm_text(b)
    if not x or not y:
        return True
    if x == y:
        return True
    return x[:24] == y[:24] or x in y or y in x


_CHANNEL_ALIASES = (
    ("cash", ("cash", "nagd", "nagad", "नकद")),
    ("upi", ("upi", "phone pe", "phonepe", "gpay", "google pe", "googlepay", "paytm")),
    ("bank", ("bank", "online", "neft", "rtgs", "imps", "cheque", "check")),
)


def _payment_channel(text: Any, mode: Any = "") -> str:
    blob = _norm_text(f"{mode or ''} {text or ''}")
    for channel, aliases in _CHANNEL_ALIASES:
        if any(alias in blob for alias in aliases):
            return channel
    return ""


def _distinctive_payment_text(text: Any) -> str:
    t = _norm_text(text)
    if not t or t.startswith("payment"):
        return ""
    return t


def _same_payment_channel(a_text: Any, a_mode: Any, b_text: Any, b_mode: Any) -> bool:
    left = _payment_channel(a_text, a_mode)
    right = _payment_channel(b_text, b_mode)
    if left and right and left != right:
        return False
    da = _distinctive_payment_text(a_text)
    db = _distinctive_payment_text(b_text)
    if da and db and da != db and da[:24] != db[:24] and da not in db and db not in da:
        return False
    return True


def _find_vendor_payment_ledger_twin(db: Session, payload: dict[str, Any]) -> Any | None:
    """Same vendor + date + debit + similar text → reuse (manual vs voucher lock)."""
    debit = _payload_amount(payload, "debit_amount", "debit")
    credit = _payload_amount(payload, "credit_amount", "credit")
    if debit <= 0 or credit > 0:
        return None
    vendor_id = _payload_party_id(payload, "vendor_id")
    day = str(payload.get("entry_date") or payload.get("date") or "").strip()[:10]
    if not vendor_id or not day:
        return None
    model = get_model("vendor_ledger_entries")
    q = db.query(model).filter(model.vendor_id == vendor_id)
    if hasattr(model, "deleted_at"):
        q = q.filter(model.deleted_at.is_(None))
    ref_id = str(payload.get("reference_id") or "").strip()
    text = payload.get("work") or payload.get("particulars")
    mode = payload.get("payment_mode")
    hits = []
    for row in q.all():
        if str(getattr(row, "entry_date", None) or "")[:10] != day:
            continue
        if round(float(getattr(row, "debit_amount", None) or getattr(row, "debit", None) or 0), 2) != debit:
            continue
        if round(float(getattr(row, "credit_amount", None) or getattr(row, "credit", None) or 0), 2) > 0:
            continue
        hits.append(row)
    if ref_id:
        for row in hits:
            if str(getattr(row, "reference_id", None) or "") == ref_id:
                return row
    for row in hits:
        if _same_payment_channel(
            text,
            mode,
            getattr(row, "work", None) or getattr(row, "particulars", None),
            getattr(row, "payment_mode", None),
        ):
            return row
    return None


def _find_vendor_voucher_twin(db: Session, payload: dict[str, Any]) -> Any | None:
    if str(payload.get("payee_type") or "").strip().lower() != "vendor":
        return None
    payee_id = str(payload.get("payee_id") or "").strip()
    day = str(payload.get("voucher_date") or payload.get("date") or "").strip()[:10]
    amount = _payload_amount(payload, "amount")
    if not payee_id or not day or amount <= 0:
        return None
    model = get_model("vouchers")
    q = db.query(model).filter(model.payee_id == payee_id)
    if hasattr(model, "deleted_at"):
        q = q.filter(model.deleted_at.is_(None))
    text = payload.get("particulars")
    mode = payload.get("payment_mode")
    for row in q.all():
        if str(getattr(row, "payee_type", None) or "").lower() != "vendor":
            continue
        if str(getattr(row, "voucher_date", None) or getattr(row, "date", None) or "")[:10] != day:
            continue
        if round(float(getattr(row, "amount", None) or 0), 2) != amount:
            continue
        if _same_payment_channel(
            text,
            mode,
            getattr(row, "particulars", None),
            getattr(row, "payment_mode", None),
        ):
            return row
    return None


def _reuse_existing_row(db: Session, resource: str, row: Any, payload: dict[str, Any]) -> dict[str, Any]:
    from app.core.cache import invalidate_on_resource_write

    assert_account_period_unlocked(db, resource, row, payload)
    twin_id = str(row.id)
    apply_payload(get_model(resource), row, {**payload, "id": twin_id}, is_create=False)
    if payload.get("reference_id") and hasattr(row, "reference_id"):
        row.reference_id = str(payload.get("reference_id") or "")[:36] or row.reference_id
    if payload.get("reference_type") and hasattr(row, "reference_type"):
        row.reference_type = str(payload.get("reference_type") or row.reference_type)
    if hasattr(row, "updated_at"):
        row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    invalidate_on_resource_write(resource)
    _notify(resource, "updated", twin_id, row)
    return row_to_dict(row)


def create_row(db: Session, resource: str, payload: dict[str, Any]) -> dict[str, Any]:
    from sqlalchemy.exc import OperationalError, ProgrammingError, StatementError, DataError
    from app.core.cache import invalidate_on_resource_write

    model = get_model(resource)
    record_id = payload.get("id") or str(uuid.uuid4())
    # Guard: MySQL historically used VARCHAR(36); long job-sheet ledger ids are up to ~83 chars.
    # Remap only pathological keys (not normal job-sheet composite ids).
    if isinstance(record_id, str) and len(record_id) > 191:
        record_id = str(uuid.uuid4())
        payload = {**payload, "id": record_id}

    assert_account_period_unlocked(db, resource, payload)

    if resource == "account_period_locks":
        existing_lock = db.get(model, record_id)
        if existing_lock is not None:
            if hasattr(existing_lock, "deleted_at"):
                existing_lock.deleted_at = None
            apply_payload(model, existing_lock, {**payload, "id": record_id}, is_create=False)
            if hasattr(existing_lock, "updated_at"):
                existing_lock.updated_at = datetime.utcnow()
            db.commit()
            db.refresh(existing_lock)
            from app.core.cache import invalidate_on_resource_write as _inv

            _inv(resource)
            _notify(resource, "updated", record_id, existing_lock)
            return row_to_dict(existing_lock)

    # Job-sheet vendor/labour credits must be idempotent. Re-saving a job sheet used to
    # INSERT a fresh UUID while the legacy compound-id row (no reference_id) stayed → doubles.
    if resource in _JOB_SHEET_LEDGER_PARTY:
        by_id = db.get(model, record_id)
        if by_id is not None and getattr(by_id, "deleted_at", None) is not None:
            # Revive soft-deleted deterministic id instead of forcing a new UUID.
            by_id.deleted_at = None
            if hasattr(by_id, "status") and str(getattr(by_id, "status", "") or "").lower() == "deleted":
                by_id.status = "active"
            apply_payload(model, by_id, {**payload, "id": record_id}, is_create=False)
            if hasattr(by_id, "updated_at"):
                by_id.updated_at = datetime.utcnow()
            db.commit()
            db.refresh(by_id)
            invalidate_on_resource_write(resource)
            _notify(resource, "updated", record_id, by_id)
            return row_to_dict(by_id)
        if by_id is not None:
            # Same id already live → update in place (parallel Save Job Sheet / Work Orders).
            return update_row(db, resource, record_id, {**payload, "id": record_id})
        twin = _find_job_sheet_ledger_twin(db, resource, payload)
        if twin is not None:
            twin_id = str(twin.id)
            apply_payload(model, twin, {**payload, "id": twin_id}, is_create=False)
            # Tag legacy rows so the next save matches by reference_id.
            if payload.get("reference_id") and hasattr(twin, "reference_id"):
                twin.reference_id = str(payload.get("reference_id") or "")[:36] or twin.reference_id
            if payload.get("reference_type") and hasattr(twin, "reference_type"):
                twin.reference_type = "job_sheet"
            if hasattr(twin, "updated_at"):
                twin.updated_at = datetime.utcnow()
            db.commit()
            db.refresh(twin)
            invalidate_on_resource_write(resource)
            _notify(resource, "updated", twin_id, twin)
            return row_to_dict(twin)
        pay_twin = _find_vendor_payment_ledger_twin(db, payload)
        if pay_twin is not None:
            return _reuse_existing_row(db, resource, pay_twin, payload)

    if resource == "vouchers":
        v_twin = _find_vendor_voucher_twin(db, payload)
        if v_twin is not None:
            return _reuse_existing_row(db, resource, v_twin, payload)

    existing_by_id = db.get(model, record_id)
    if existing_by_id is not None:
        # Soft-deleted rows still occupy PK — revive instead of 409 (audit restore / undo).
        if hasattr(existing_by_id, "deleted_at") and getattr(existing_by_id, "deleted_at", None) is not None:
            existing_by_id.deleted_at = None
            if hasattr(existing_by_id, "status") and str(
                getattr(existing_by_id, "status", "") or ""
            ).lower() == "deleted":
                existing_by_id.status = "active"
            safe_payload = {
                k: v
                for k, v in {**payload, "id": record_id}.items()
                if k not in ("deleted_at", "deletedAt")
            }
            apply_payload(model, existing_by_id, safe_payload, is_create=False)
            if hasattr(existing_by_id, "updated_at"):
                existing_by_id.updated_at = datetime.utcnow()
            db.commit()
            db.refresh(existing_by_id)
            invalidate_on_resource_write(resource)
            _notify(resource, "updated", record_id, existing_by_id)
            return row_to_dict(existing_by_id)
        raise HTTPException(status_code=409, detail="Id already exists")
    assert_account_period_unlocked(db, resource, payload)
    assert_labour_period_unlocked(resource, payload)
    assert_labour_empcode_unique(db, resource, record_id, payload)
    payload = _stamp_attendance_user_edited(resource, payload)
    payload = _offload_files(db, resource, record_id, payload)
    row = model(id=record_id)
    apply_payload(model, row, {**payload, "id": record_id}, is_create=True)
    db.add(row)
    try:
        db.commit()
    except (OperationalError, ProgrammingError, StatementError, DataError) as exc:
        db.rollback()
        # Retry: stash list/dict fields only in data_json (missing/broken JSON columns)
        print(f"[resource_service] create retry for {resource}: {exc}")
        row = model(id=record_id)
        apply_payload(model, row, {**payload, "id": record_id}, is_create=True)
        _strip_json_columns(model, row, payload)
        db.add(row)
        try:
            db.commit()
        except Exception as exc2:  # noqa: BLE001
            db.rollback()
            raise HTTPException(
                status_code=500,
                detail=f"Create failed for '{resource}': {exc2}",
            ) from exc2
    db.refresh(row)
    invalidate_on_resource_write(resource)
    _notify(resource, "created", record_id, row)
    relinked = _relink_after_labour_write(db, resource, row, None)
    _settle_attendance_meter(db, resource, row)
    out = row_to_dict(row)
    if relinked:
        out["relinked_attendance"] = relinked
    return out


def update_row(db: Session, resource: str, record_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    from sqlalchemy.exc import OperationalError, ProgrammingError, StatementError
    from app.core.cache import invalidate_on_resource_write

    model = get_model(resource)
    row = db.get(model, record_id)
    if not row:
        raise HTTPException(status_code=404, detail="Not found")

    # Soft-deleted rows: allow revive via update (audit Restore / navbar Undo).
    if hasattr(row, "deleted_at") and row.deleted_at is not None:
        row.deleted_at = None
        if hasattr(row, "status") and str(getattr(row, "status", "") or "").lower() == "deleted":
            row.status = "active"

    client_updated = _parse_dt(payload.get("updated_at"))
    if client_updated and getattr(row, "updated_at", None) and client_updated < row.updated_at:
        raise HTTPException(status_code=409, detail="Conflict: server has a newer version")

    assert_account_period_unlocked(db, resource, row, payload)
    assert_labour_period_unlocked(resource, row, payload)
    assert_labour_empcode_unique(db, resource, record_id, payload)
    old_code = getattr(row, "code", None) if resource == "labour" else None
    old_att_key = _att_key(row) if resource == "labour_attendance" else None
    payload = _stamp_attendance_user_edited(resource, payload, existing=row)
    payload = _offload_files(db, resource, record_id, payload)
    payload = _reconcile_ledger_amounts(model, row, payload)
    safe_payload = {
        k: v
        for k, v in {**payload, "id": record_id}.items()
        if k not in ("deleted_at", "deletedAt")
    }
    apply_payload(model, row, safe_payload, is_create=False)
    try:
        db.commit()
    except (OperationalError, ProgrammingError, StatementError):
        db.rollback()
        row = db.get(model, record_id)
        if row is not None and hasattr(row, "deleted_at") and row.deleted_at is not None:
            row.deleted_at = None
        apply_payload(model, row, safe_payload, is_create=False)
        _strip_json_columns(model, row, safe_payload)
        try:
            db.commit()
        except Exception as exc2:  # noqa: BLE001
            db.rollback()
            raise HTTPException(
                status_code=500,
                detail=f"Update failed for '{resource}': {exc2}",
            ) from exc2
    db.refresh(row)
    invalidate_on_resource_write(resource)
    _notify(resource, "updated", record_id, row)
    relinked = _relink_after_labour_write(db, resource, row, old_code)
    if old_att_key:
        _settle_attendance_meter(db, resource, row, {"labour_id": old_att_key[0], "attendance_date": old_att_key[1]})
    out = row_to_dict(row)
    if relinked:
        out["relinked_attendance"] = relinked
    return out


def delete_row(db: Session, resource: str, record_id: str) -> dict[str, Any]:
    from app.core.cache import invalidate_on_resource_write

    model = get_model(resource)
    row = db.get(model, record_id)
    if not row or (hasattr(row, "deleted_at") and row.deleted_at is not None):
        raise HTTPException(status_code=404, detail="Not found")
    assert_account_period_unlocked(db, resource, row)
    assert_labour_period_unlocked(resource, row)
    if hasattr(row, "deleted_at"):
        row.deleted_at = datetime.utcnow()
        if hasattr(row, "status"):
            row.status = "deleted"
        if hasattr(row, "updated_at"):
            row.updated_at = datetime.utcnow()
        # Free UNIQUE(name) on soft-delete so "Manager (Copy)" can be recreated
        if resource in ("roles",) and hasattr(row, "name") and row.name:
            row.name = f"{row.name}__deleted__{record_id[:8]}"
        db.commit()
    else:
        db.delete(row)
        db.commit()
    invalidate_on_resource_write(resource)
    _notify(resource, "deleted", record_id, row)
    _settle_attendance_meter(db, resource, row)
    return {"success": True, "id": record_id}


def upsert_row(db: Session, resource: str, record_id: str, payload: dict[str, Any], client_updated: datetime | None):
    """Used by sync push — last-write-wins."""
    from app.core.cache import invalidate_on_resource_write

    model = get_model(resource)
    row = db.get(model, record_id)
    # Locked hisaab period: silently skip offline/sync pushes instead of erroring the batch.
    try:
        assert_account_period_unlocked(db, resource, row, payload)
        assert_labour_period_unlocked(resource, row, payload)
        assert_labour_empcode_unique(db, resource, record_id, payload)
    except HTTPException:
        return "skipped"
    old_code = getattr(row, "code", None) if (resource == "labour" and row is not None) else None
    payload = _stamp_attendance_user_edited(resource, payload, existing=row)
    payload = _offload_files(db, resource, record_id, payload)
    now = client_updated or datetime.utcnow()
    if row is None:
        # Offline/desktop sync used to push a fresh UUID for the same job-sheet
        # credit while the live twin stayed → vendor ledger doubles.
        twin = _find_job_sheet_ledger_twin(db, resource, payload)
        if twin is None and resource == "vendor_ledger_entries":
            twin = _find_vendor_payment_ledger_twin(db, payload)
        if twin is None and resource == "vouchers":
            twin = _find_vendor_voucher_twin(db, payload)
        if twin is not None:
            apply_payload(model, twin, {**payload, "id": twin.id}, is_create=False)
            if payload.get("reference_id") and hasattr(twin, "reference_id"):
                twin.reference_id = str(payload.get("reference_id") or "")[:36] or twin.reference_id
            if payload.get("reference_type") and hasattr(twin, "reference_type"):
                twin.reference_type = str(payload.get("reference_type") or twin.reference_type)
            twin.updated_at = now
            twin.synced_from = "client"
            db.commit()
            invalidate_on_resource_write(resource)
            _notify(resource, "updated", str(twin.id), twin)
            _settle_attendance_meter(db, resource, twin)
            return "updated"
        row = model(id=record_id)
        apply_payload(model, row, {**payload, "id": record_id}, is_create=True)
        row.updated_at = now
        row.synced_from = "client"
        db.add(row)
        db.commit()
        invalidate_on_resource_write(resource)
        _notify(resource, "created", record_id, row)
        _relink_after_labour_write(db, resource, row, None)
        _settle_attendance_meter(db, resource, row)
        return "created"
    if row.updated_at and now < row.updated_at:
        return "skipped"
    # Soft-deleted rows must stay deleted. A stale client upsert used to
    # clear deleted_at=NULL here and resurrect entries a few minutes later.
    if getattr(row, "deleted_at", None) is not None:
        return "skipped"
    # Strip deleted_at so apply_payload cannot resurrect via payload null.
    safe_payload = {k: v for k, v in payload.items() if k != "deleted_at"}
    apply_payload(model, row, {**safe_payload, "id": record_id}, is_create=False)
    row.updated_at = now
    row.synced_from = "client"
    db.commit()
    invalidate_on_resource_write(resource)
    _notify(resource, "updated", record_id, row)
    _relink_after_labour_write(db, resource, row, old_code)
    _settle_attendance_meter(db, resource, row)
    return "updated"
