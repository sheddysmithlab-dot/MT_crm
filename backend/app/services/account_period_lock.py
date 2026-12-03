"""Per-party calendar-month account freeze.

A live row in crm_account_period_locks (party_type + party_id + YYYY-MM)
freezes that account for the month: ledger / voucher / cash-receipt /
labour-attendance writes return HTTP 423. Source documents (job sheet, invoice)
may still save; their ledger posts are rejected here.
"""
from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.db.registry import RESOURCE_MODELS

_SKIP = frozenset({"account_period_locks"})

# store → (party_type, id keys, date keys)
_RESOURCES: dict[str, tuple[str, tuple[str, ...], tuple[str, ...]]] = {
    "vendor_ledger_entries": ("vendor", ("vendor_id", "vendorId"), ("entry_date", "date")),
    "labour_ledger_entries": ("labour", ("labour_id", "labourId"), ("entry_date", "date")),
    "labour_attendance": ("labour", ("labour_id", "labourId"), ("attendance_date", "date")),
    "weekly_balances": ("labour", ("labour_id", "labourId"), ("week_start", "start_date", "weekStart")),
    "customer_ledger_entries": ("customer", ("customer_id", "customerId"), ("entry_date", "date")),
    "cash_receipts": ("customer", ("customer_id", "customerId"), ("receipt_date", "date")),
    "supplier_ledger_entries": ("supplier", ("supplier_id", "supplierId"), ("entry_date", "date")),
}

_VOUCHER_TYPES = frozenset({"vendor", "labour", "supplier"})


def period_of(day: str) -> str:
    return str(day or "").strip()[:7]


def _get(source: Any, key: str) -> Any:
    if source is None:
        return None
    if isinstance(source, dict):
        return source.get(key)
    return getattr(source, key, None)


def _first(source: Any, keys: tuple[str, ...]) -> str:
    for key in keys:
        val = _get(source, key)
        if val not in (None, ""):
            return str(val).strip()
    return ""


def _parties_from_source(resource: str, source: Any) -> list[tuple[str, str, str]]:
    if source is None:
        return []
    if resource == "vouchers":
        ptype = str(_get(source, "payee_type") or "").strip().lower()
        if ptype not in _VOUCHER_TYPES:
            return []
        pid = str(_get(source, "payee_id") or "").strip()
        day = _first(source, ("voucher_date", "date"))
        period = period_of(day)
        if pid and period:
            return [(ptype, pid, period)]
        return []
    spec = _RESOURCES.get(resource)
    if not spec:
        return []
    ptype, id_keys, date_keys = spec
    pid = _first(source, id_keys)
    period = period_of(_first(source, date_keys))
    if pid and period:
        return [(ptype, pid, period)]
    return []


def is_period_locked(db: Session, party_type: str, party_id: str, period: str) -> bool:
    model = RESOURCE_MODELS["account_period_locks"]
    q = db.query(model).filter(
        model.party_type == str(party_type or "").strip().lower(),
        model.party_id == str(party_id or "").strip(),
        model.period == str(period or "").strip()[:7],
    )
    if hasattr(model, "deleted_at"):
        q = q.filter(model.deleted_at.is_(None))
    row = q.first()
    if row is None:
        return False
    locked = getattr(row, "locked", 1)
    if locked in (0, "0", False, "false"):
        return False
    status = str(getattr(row, "status", "") or "").strip().lower()
    return status not in ("unlocked", "open")


def assert_account_period_unlocked(db: Session, resource: str, *sources: Any) -> None:
    if resource in _SKIP:
        return
    seen: set[tuple[str, str, str]] = set()
    hits: list[tuple[str, str, str]] = []
    for src in sources:
        for item in _parties_from_source(resource, src):
            if item not in seen:
                seen.add(item)
                hits.append(item)
    for party_type, party_id, period in hits:
        if is_period_locked(db, party_type, party_id, period):
            label = {
                "vendor": "Vendor",
                "labour": "Employee",
                "customer": "Customer",
                "supplier": "Supplier",
            }.get(party_type, party_type.title())
            raise HTTPException(
                status_code=423,
                detail=(
                    f"{label} account is locked for {period}. "
                    "Unlock the month to add or change entries."
                ),
            )
