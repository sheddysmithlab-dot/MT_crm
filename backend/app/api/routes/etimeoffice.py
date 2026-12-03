"""eTimeOffice / Team Office attendance integration endpoints."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.models import User
from app.db.session import get_db
from app.services.etimeoffice_client import ETimeOfficeError, credentials_configured
from app.services.etimeoffice_sync import sync_punches, test_connection

router = APIRouter()

PRIVILEGED = {"super admin", "director", "admin"}


def _require_staff(user: User) -> None:
    role = str(getattr(user, "role", "") or "").strip().lower()
    if role not in PRIVILEGED and role not in {"accountant", "manager", "hr"}:
        # Allow any authenticated CRM user to sync attendance for shop floor use
        if not user:
            raise HTTPException(status_code=403, detail="Not allowed")


class SyncBody(BaseModel):
    from_date: Optional[str] = Field(None, description="YYYY-MM-DD")
    to_date: Optional[str] = Field(None, description="YYYY-MM-DD")
    emp_code: str = Field("ALL", description="eTimeOffice Empcode or ALL")


class MergeBody(BaseModel):
    target_id: str = Field(..., description="Employee that stays (gets the Emp Code)")
    source_id: str = Field(..., description="Employee that is merged in and soft-deleted")
    code: Optional[str] = Field(None, description="Emp Code to assign to target")
    recalc_zero_payments: bool = Field(True, description="Re-price ₹0 machine rows with target rate")
    dry_run: bool = Field(False, description="Only count what would move")


@router.post("/merge-labour")
def etimeoffice_merge_labour(
    body: MergeBody,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Merge a machine-created placeholder employee into the real employee
    (same person). Locked period is never touched."""
    _require_staff(user)
    from app.services.labour_merge import merge_labour_accounts
    from app.services.resource_service import set_write_actor

    actor = str(getattr(user, "id", "") or "")
    if actor:
        set_write_actor(actor)
    return merge_labour_accounts(
        db,
        target_id=body.target_id.strip(),
        source_id=body.source_id.strip(),
        code=body.code,
        recalc_zero_payments=body.recalc_zero_payments,
        dry_run=body.dry_run,
    )


def _parse_day(value: Optional[str]) -> Optional[date]:
    if not value:
        return None
    text = str(value).strip()[:10]
    try:
        return date.fromisoformat(text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid date: {value}") from exc


@router.get("/status")
def etimeoffice_status(user: User = Depends(get_current_user)) -> dict[str, Any]:
    _require_staff(user)
    return {
        "enabled": bool(settings.ETIMEOFFICE_ENABLED),
        "configured": credentials_configured(),
        "corp_id": (settings.ETIMEOFFICE_CORP_ID or "").strip() or None,
        "username": (settings.ETIMEOFFICE_USERNAME or "").strip() or None,
        "base_url": (settings.ETIMEOFFICE_BASE_URL or "").rstrip("/"),
        "auto_sync": bool(settings.ETIMEOFFICE_AUTO_SYNC),
        "sync_interval_min": int(settings.ETIMEOFFICE_SYNC_INTERVAL_MIN or 30),
        "lookback_days": int(settings.ETIMEOFFICE_LOOKBACK_DAYS or 7),
        "late_after": settings.ETIMEOFFICE_LATE_AFTER,
        "standard_hours": float(settings.ETIMEOFFICE_STANDARD_HOURS or 9),
        "password_set": bool(settings.ETIMEOFFICE_PASSWORD),
    }


@router.post("/test")
def etimeoffice_test(
    emp_code: str = Query("ALL"),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_staff(user)
    try:
        return test_connection(emp_code=emp_code or "ALL")
    except ETimeOfficeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/sync")
def etimeoffice_sync(
    body: SyncBody | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_staff(user)
    body = body or SyncBody()
    try:
        result = sync_punches(
            db,
            from_date=_parse_day(body.from_date),
            to_date=_parse_day(body.to_date),
            emp_code=(body.emp_code or "ALL").strip() or "ALL",
            actor_user_id=str(getattr(user, "id", "") or "") or None,
        )
        result["synced_at"] = datetime.utcnow().isoformat() + "Z"
        return result
    except ETimeOfficeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Sync failed: {exc}") from exc
