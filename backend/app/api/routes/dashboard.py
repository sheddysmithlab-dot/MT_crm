"""Additive dashboard aggregation — does not replace Dexie client aggregations."""
from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.cache import cache_get, cache_set, dashboard_key
from app.db.session import get_db
from app.db.models import User
from app.db.registry import RESOURCE_MODELS
from app.services import resource_service as svc

router = APIRouter()

_COUNT_RESOURCES = (
    "customers",
    "inspections",
    "estimates",
    "jobsheets",
    "sell_challans",
    "challans",
    "invoices",
    "vendors",
    "labour",
    "inventory_items",
    "cash_receipts",
)


def _in_range(row: dict[str, Any], fields: list[str], start: str, end: str) -> bool:
    raw = None
    for field in fields:
        if row.get(field):
            raw = row.get(field)
            break
    if not raw:
        raw = row.get("date") or row.get("created_at") or row.get("createdAt") or ""
    value = str(raw)[:10]
    if not value:
        return False
    return start <= value <= end


def _amount(row: dict[str, Any], keys: list[str]) -> float:
    for key in keys:
        try:
            return float(row.get(key) or 0)
        except (TypeError, ValueError):
            continue
    return 0.0


def _count_rows(db: Session, resource: str) -> int:
    model = RESOURCE_MODELS.get(resource)
    if not model:
        return 0
    query = db.query(model)
    if hasattr(model, "deleted_at"):
        query = query.filter(model.deleted_at.is_(None))
    return int(query.count())


@router.get("/summary")
def dashboard_summary(
    date_from: str = Query(..., alias="from"),
    date_to: str = Query(..., alias="to"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    start = str(date_from)[:10]
    end = str(date_to)[:10]
    key = dashboard_key(start, end)
    cached = cache_get(key)
    if isinstance(cached, dict) and cached.get("success"):
        cached["cache"] = "hit"
        return cached

    totals = {name: _count_rows(db, name) for name in _COUNT_RESOURCES}

    # Range-filtered job-flow counts (load recent pages only — additive, not full table dump)
    range_counts: dict[str, int] = {}
    money: dict[str, float] = {
        "invoice_total": 0.0,
        "cash_receipt_total": 0.0,
        "estimate_total": 0.0,
    }

    def _scan(
        resource: str,
        date_fields: list[str],
        *,
        money_bucket: str | None = None,
        money_fields: list[str] | None = None,
    ) -> int:
        if resource not in RESOURCE_MODELS:
            return 0
        rows = svc.list_rows(db, resource, skip=0, limit=500)
        matched = 0
        for row in rows:
            if not _in_range(row, date_fields, start, end):
                continue
            matched += 1
            if money_bucket and money_fields:
                money[money_bucket] = money.get(money_bucket, 0.0) + _amount(row, money_fields)
        return matched

    range_counts["inspections"] = _scan("inspections", ["date", "inspectionDate", "created_at", "createdAt"])
    range_counts["estimates"] = _scan(
        "estimates",
        ["date", "created_at", "createdAt"],
        money_bucket="estimate_total",
        money_fields=["grand_total", "grandTotal", "total_amount", "totalAmount", "total"],
    )
    range_counts["jobsheets"] = _scan("jobsheets", ["date", "created_at", "createdAt"])
    range_counts["challans"] = _scan("challans", ["date", "challan_date", "created_at"]) + _scan(
        "sell_challans", ["date", "challan_date", "created_at"]
    )
    range_counts["invoices"] = _scan(
        "invoices",
        ["invoice_date", "date", "created_at"],
        money_bucket="invoice_total",
        money_fields=["grand_total", "grandTotal", "total_amount", "totalAmount", "total"],
    )
    range_counts["cash_receipts"] = _scan(
        "cash_receipts",
        ["date", "receipt_date", "created_at"],
        money_bucket="cash_receipt_total",
        money_fields=["amount", "total_amount", "totalAmount", "payment_received"],
    )

    payload = {
        "success": True,
        "from": start,
        "to": end,
        "generated_at": datetime.utcnow().isoformat() + "Z",
        "totals": totals,
        "range_counts": range_counts,
        "money": money,
        "cache": "miss",
    }
    cache_set(key, {**payload, "cache": "hit"}, ttl=90)
    return payload
