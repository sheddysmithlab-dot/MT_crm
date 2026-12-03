"""Public website → CRM lead intake (no JWT)."""
from __future__ import annotations

import time
import uuid
from collections import defaultdict
from datetime import datetime
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.db.models import Customer

router = APIRouter()

# Simple in-memory rate limit: max N creates per IP per window
_RATE_WINDOW_SEC = 60
_RATE_MAX = 8
_hits: dict[str, list[float]] = defaultdict(list)


class PublicLeadIn(BaseModel):
    name: Optional[str] = None
    phone: str = Field(..., min_length=8, max_length=20)
    email: Optional[str] = None
    city: Optional[str] = None
    vehicle: Optional[str] = None
    reg: Optional[str] = None
    damage: Optional[list[str]] = None
    towing: Optional[str] = None
    datetime: Optional[str] = None
    notes: Optional[str] = None
    source: str = "website"
    # honeypot — bots fill this; humans leave empty
    website: Optional[str] = None


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for") or ""
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    if request.client:
        return request.client.host or "unknown"
    return "unknown"


def _rate_ok(ip: str) -> bool:
    now = time.time()
    bucket = _hits[ip]
    _hits[ip] = [t for t in bucket if now - t < _RATE_WINDOW_SEC]
    if len(_hits[ip]) >= _RATE_MAX:
        return False
    _hits[ip].append(now)
    return True


def _build_notes(body: PublicLeadIn) -> str:
    lines = ["[Website Estimate Request]"]
    if body.damage:
        lines.append("Work: " + ", ".join(body.damage))
    if body.towing:
        lines.append(f"Towing: {body.towing}")
    if body.datetime:
        lines.append(f"Preferred: {body.datetime}")
    if body.vehicle:
        lines.append(f"Vehicle: {body.vehicle}")
    if body.reg:
        lines.append(f"Reg: {body.reg}")
    if body.notes:
        lines.append(f"Notes: {body.notes}")
    return "\n".join(lines)


@router.post("/leads", status_code=status.HTTP_201_CREATED)
def create_public_lead(
    body: PublicLeadIn,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if body.website:
        # honeypot tripped — pretend success
        return {"ok": True, "id": None}

    ip = _client_ip(request)
    if not _rate_ok(ip):
        raise HTTPException(status_code=429, detail="Too many requests. Try again shortly.")

    phone = "".join(ch for ch in body.phone if ch.isdigit() or ch in "+")
    if len(phone) < 10:
        raise HTTPException(status_code=400, detail="Valid phone number is required")

    name = (body.name or "").strip() or f"Website lead ({phone[-10:]})"
    vehicles: list[str] = []
    if body.reg and str(body.reg).strip():
        vehicles.append(str(body.reg).strip())
    elif body.vehicle and str(body.vehicle).strip():
        vehicles.append(str(body.vehicle).strip())

    now = datetime.utcnow()
    cid = str(uuid.uuid4())
    row = Customer(
        id=cid,
        name=name[:255],
        phone=phone[:64],
        email=(body.email or None),
        type="lead",
        company=None,
        status="hot",
        address=None,
        city=(body.city or None),
        vehicles=vehicles or None,
        notes=_build_notes(body),
        source="website",
        created_at=now,
        updated_at=now,
        synced_from="website",
    )
    # source column may be missing on older DBs — set via setattr safely
    try:
        db.add(row)
        db.commit()
        db.refresh(row)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        # Retry without source if column missing
        msg = str(exc).lower()
        if "source" in msg or "unknown column" in msg:
            row2 = Customer(
                id=cid,
                name=name[:255],
                phone=phone[:64],
                email=(body.email or None),
                type="lead",
                status="hot",
                city=(body.city or None),
                vehicles=vehicles or None,
                notes=_build_notes(body) + "\nSource: website",
                created_at=now,
                updated_at=now,
                synced_from="website",
            )
            db.add(row2)
            db.commit()
            return {"ok": True, "id": cid, "type": "lead"}
        raise HTTPException(status_code=500, detail="Could not save lead") from exc

    return {"ok": True, "id": cid, "type": "lead", "status": "hot", "source": "website"}
