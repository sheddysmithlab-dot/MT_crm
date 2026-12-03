"""WhatsApp Data inbox + AI settings + group map + review/submit.

Complements whatsapp_capture.py (extension intake). Same auth patterns.
"""
from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime
from decimal import Decimal
from threading import Lock
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.routes.whatsapp_capture import require_capture_access
from app.core.config import settings
from app.db.models import User
from app.db.models_file_vault import FileVault
from app.db.models_whatsapp import (
    WaAiSettings,
    WaAnalysisJob,
    WaCapture,
    WaCaptureItem,
    WaCaptureMedia,
    WaCaptureSubmission,
    WaGroupModuleMap,
)
from app.db.session import Base, engine, get_db

router = APIRouter()

_tables_ready = False
_tables_lock = Lock()

MODULE_IDS = ("jobs", "accounts", "customer", "vendors", "supplier", "labour", "other")


def _ensure_tables() -> None:
    global _tables_ready
    if _tables_ready:
        return
    with _tables_lock:
        if _tables_ready:
            return
        Base.metadata.create_all(
            bind=engine,
            tables=[
                WaAiSettings.__table__,
                WaGroupModuleMap.__table__,
                WaCaptureMedia.__table__,
                WaCaptureItem.__table__,
                WaCaptureSubmission.__table__,
                WaAnalysisJob.__table__,
                WaCapture.__table__,
            ],
        )
        _tables_ready = True


def _db(db: Session = Depends(get_db)) -> Session:
    _ensure_tables()
    return db


def _iso(dt: Optional[datetime]) -> Optional[str]:
    return f"{dt.isoformat()}Z" if dt else None


def _norm_vehicle(value: Optional[str]) -> str:
    return "".join(ch for ch in str(value or "").upper() if ch.isalnum())


def _norm_group(name: Optional[str]) -> str:
    return " ".join(str(name or "").strip().lower().split())


def _fernet():
    """Optional Fernet from JWT_SECRET for API key at-rest encryption."""
    try:
        from cryptography.fernet import Fernet
        import base64

        raw = (settings.JWT_SECRET or "dev").encode("utf-8")
        key = base64.urlsafe_b64encode(hashlib.sha256(raw).digest())
        return Fernet(key)
    except Exception:  # noqa: BLE001
        return None


def _encrypt_secret(plain: str) -> str:
    f = _fernet()
    if not f:
        return plain
    return f.encrypt(plain.encode("utf-8")).decode("utf-8")


def _decrypt_secret(cipher: Optional[str]) -> Optional[str]:
    if not cipher:
        return None
    f = _fernet()
    if not f:
        return cipher
    try:
        return f.decrypt(cipher.encode("utf-8")).decode("utf-8")
    except Exception:  # noqa: BLE001
        return None


def _item_dict(it: WaCaptureItem) -> dict[str, Any]:
    return {
        "id": it.id,
        "sort_order": it.sort_order,
        "work_name": it.work_name,
        "category": it.category,
        "qty": float(it.qty or 0),
        "unit": it.unit,
        "rate": float(it.rate or 0),
        "amount": float(it.amount or 0),
        "notes": it.notes,
        "source": it.source,
        "rate_memory_id": it.rate_memory_id,
    }


def _media_dict(m: WaCaptureMedia, vault_row: FileVault | None = None) -> dict[str, Any]:
    vault_id = getattr(m, "vault_id", None) or (vault_row.id if vault_row else None)
    token = vault_row.token if vault_row else None
    public = f"/api/public/files/{token}" if token else None
    return {
        "id": m.id,
        "media_kind": m.media_kind,
        "mime_type": m.mime_type,
        "file_name": m.file_name,
        "storage_path": m.storage_path,
        "file_size": m.file_size,
        "sort_order": m.sort_order,
        "vault_id": vault_id,
        "url": public or (f"/api/files/{vault_id}" if vault_id else None),
        "expires_at": f"{vault_row.expires_at.isoformat()}Z" if vault_row and vault_row.expires_at else None,
    }


def _vault_map(db: Session, media_rows: list[WaCaptureMedia]) -> dict[str, FileVault]:
    ids = [getattr(m, "vault_id", None) for m in media_rows if getattr(m, "vault_id", None)]
    if not ids:
        return {}
    rows = db.query(FileVault).filter(FileVault.id.in_(ids), FileVault.deleted_at.is_(None)).all()
    return {r.id: r for r in rows}


def _inbox_capture_dict(
    c: WaCapture,
    items: list[WaCaptureItem] | None = None,
    media: list[WaCaptureMedia] | None = None,
    vault_rows: dict[str, FileVault] | None = None,
) -> dict[str, Any]:
    return {
        "id": c.id,
        "sender_name": c.sender_name,
        "sender_phone": c.sender_phone,
        "chat_id": c.chat_id,
        "chat_type": c.chat_type,
        "chat_name": c.chat_name,
        "target_module": c.target_module,
        "suggested_page": c.suggested_page,
        "message_text": c.message_text,
        "media_type": c.media_type or "text",
        "ocr_text": c.ocr_text,
        "transcript_text": c.transcript_text,
        "analysis_status": c.analysis_status or "none",
        "ai_doc_type": c.ai_doc_type,
        "ai_confidence": float(c.ai_confidence) if c.ai_confidence is not None else None,
        "vehicle_no": c.vehicle_no,
        "vehicle_no_norm": c.vehicle_no_norm,
        "extracted_json": c.extracted_json,
        "review_json": c.review_json,
        "captured_at": _iso(c.captured_at),
        "status": c.status,
        "category": c.category,
        "submit_mode": c.submit_mode,
        "submitted_module": c.submitted_module,
        "submitted_page": c.submitted_page,
        "module_record_id": c.module_record_id,
        "addon_record_ids": c.addon_record_ids,
        "existing_customer_id": c.existing_customer_id,
        "existing_customer_name": c.existing_customer_name,
        "items": [_item_dict(i) for i in (items or [])],
        "media": [
            _media_dict(m, (vault_rows or {}).get(getattr(m, "vault_id", None)))
            for m in (media or [])
        ],
        "created_at": _iso(c.created_at),
        "updated_at": _iso(c.updated_at),
    }


def _resolve_module_from_group(db: Session, chat_name: Optional[str]) -> tuple[Optional[str], Optional[str]]:
    norm = _norm_group(chat_name)
    if not norm:
        return None, None
    row = (
        db.query(WaGroupModuleMap)
        .filter(WaGroupModuleMap.is_active.is_(True), WaGroupModuleMap.group_name_norm == norm)
        .first()
    )
    if not row:
        # fuzzy: group name contains mapped name
        for m in db.query(WaGroupModuleMap).filter(WaGroupModuleMap.is_active.is_(True)).all():
            if m.group_name_norm and m.group_name_norm in norm:
                return m.target_module, m.default_page
        return None, None
    return row.target_module, row.default_page


# ---------------------------------------------------------------- AI settings


class AiSettingsOut(BaseModel):
    enabled: bool
    provider: str
    model: Optional[str] = None
    vision_model: Optional[str] = None
    stt_model: Optional[str] = None
    base_url: Optional[str] = None
    api_key_hint: Optional[str] = None
    has_api_key: bool = False
    vision_enabled: bool = True
    stt_enabled: bool = True
    max_tokens: Optional[int] = 4096
    temperature: Optional[float] = 0.2


class AiSettingsIn(BaseModel):
    enabled: bool = False
    provider: str = Field("zai", max_length=32)
    model: Optional[str] = Field("glm-4.5-flash", max_length=128)
    vision_model: Optional[str] = Field("glm-4.6v-flash", max_length=128)
    stt_model: Optional[str] = Field("glm-asr-2512", max_length=128)
    base_url: Optional[str] = Field(None, max_length=255)
    api_key: Optional[str] = Field(None, max_length=512)
    vision_enabled: bool = True
    stt_enabled: bool = True
    max_tokens: Optional[int] = Field(4096, ge=256, le=128000)
    temperature: Optional[float] = Field(0.2, ge=0, le=2)


class AiTestIn(BaseModel):
    api_key: Optional[str] = Field(None, max_length=512)
    provider: Optional[str] = Field(None, max_length=32)
    model: Optional[str] = Field(None, max_length=128)
    base_url: Optional[str] = Field(None, max_length=255)


def _get_or_create_ai(db: Session) -> WaAiSettings:
    row = db.query(WaAiSettings).order_by(WaAiSettings.created_at.asc()).first()
    if row:
        return row
    now = datetime.utcnow()
    row = WaAiSettings(
        id=str(uuid.uuid4()),
        enabled=False,
        provider="zai",
        model="glm-4.5-flash",
        vision_model="glm-4.6v-flash",
        stt_model="glm-asr-2512",
        base_url=None,
        vision_enabled=True,
        stt_enabled=True,
        created_at=now,
        updated_at=now,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _ai_out(row: WaAiSettings) -> AiSettingsOut:
    return AiSettingsOut(
        enabled=bool(row.enabled),
        provider=row.provider or "zai",
        model=row.model or "glm-4.5-flash",
        vision_model=getattr(row, "vision_model", None) or "glm-4.6v-flash",
        stt_model=getattr(row, "stt_model", None) or "glm-asr-2512",
        base_url=getattr(row, "base_url", None),
        api_key_hint=row.api_key_hint,
        has_api_key=bool(row.api_key_cipher),
        vision_enabled=bool(row.vision_enabled),
        stt_enabled=bool(row.stt_enabled),
        max_tokens=row.max_tokens,
        temperature=float(row.temperature) if row.temperature is not None else 0.2,
    )


@router.get("/ai-settings", response_model=AiSettingsOut)
def get_ai_settings(user: User = Depends(require_capture_access), db: Session = Depends(_db)) -> AiSettingsOut:
    return _ai_out(_get_or_create_ai(db))


@router.put("/ai-settings", response_model=AiSettingsOut)
def put_ai_settings(
    body: AiSettingsIn,
    user: User = Depends(require_capture_access),
    db: Session = Depends(_db),
) -> AiSettingsOut:
    row = _get_or_create_ai(db)
    row.enabled = body.enabled
    row.provider = body.provider
    row.model = body.model
    if hasattr(row, "vision_model"):
        row.vision_model = body.vision_model
    if hasattr(row, "stt_model"):
        row.stt_model = body.stt_model
    if hasattr(row, "base_url"):
        row.base_url = body.base_url
    row.vision_enabled = body.vision_enabled
    row.stt_enabled = body.stt_enabled
    row.max_tokens = body.max_tokens
    row.temperature = Decimal(str(body.temperature if body.temperature is not None else 0.2))
    row.updated_by = str(user.id)
    row.updated_at = datetime.utcnow()
    if body.api_key and body.api_key.strip():
        key = body.api_key.strip()
        row.api_key_cipher = _encrypt_secret(key)
        row.api_key_hint = key[-4:] if len(key) >= 4 else "****"
    db.commit()
    db.refresh(row)
    return _ai_out(row)


@router.post("/ai-settings/test")
def test_ai_settings(
    body: AiTestIn,
    user: User = Depends(require_capture_access),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    """Ping provider with a tiny prompt (Z.AI Flash free pack)."""
    from app.services.whatsapp_ai_client import test_connection

    row = _get_or_create_ai(db)
    key = (body.api_key or "").strip() or (_decrypt_secret(row.api_key_cipher) or "")
    if not key:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail="API key required — paste Z.AI key then Test",
        )
    provider = body.provider or row.provider or "zai"
    model = body.model or row.model or "glm-4.5-flash"
    base_url = body.base_url or getattr(row, "base_url", None)
    try:
        return test_connection(api_key=key, provider=provider, model=model, base_url=base_url)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, detail=str(e)[:500]) from e


# ---------------------------------------------------------------- group map


class GroupMapIn(BaseModel):
    group_name: str = Field(..., min_length=1, max_length=191)
    target_module: str = Field(..., max_length=32)
    default_page: Optional[str] = Field(None, max_length=64)
    whatsapp_chat_id: Optional[str] = Field(None, max_length=128)
    is_active: bool = True
    notes: Optional[str] = Field(None, max_length=255)


@router.get("/group-maps")
def list_group_maps(user: User = Depends(require_capture_access), db: Session = Depends(_db)) -> dict[str, Any]:
    rows = db.query(WaGroupModuleMap).order_by(WaGroupModuleMap.group_name.asc()).all()
    return {
        "items": [
            {
                "id": r.id,
                "group_name": r.group_name,
                "group_name_norm": r.group_name_norm,
                "target_module": r.target_module,
                "default_page": r.default_page,
                "whatsapp_chat_id": r.whatsapp_chat_id,
                "is_active": bool(r.is_active),
                "notes": r.notes,
            }
            for r in rows
        ]
    }


@router.post("/group-maps", status_code=status.HTTP_201_CREATED)
def create_group_map(
    body: GroupMapIn,
    user: User = Depends(require_capture_access),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    if body.target_module not in MODULE_IDS:
        raise HTTPException(400, detail=f"target_module must be one of {MODULE_IDS}")
    norm = _norm_group(body.group_name)
    if db.query(WaGroupModuleMap.id).filter(WaGroupModuleMap.group_name_norm == norm).first():
        raise HTTPException(409, detail="Group map already exists")
    now = datetime.utcnow()
    row = WaGroupModuleMap(
        id=str(uuid.uuid4()),
        group_name=body.group_name.strip(),
        group_name_norm=norm,
        target_module=body.target_module,
        default_page=body.default_page,
        whatsapp_chat_id=body.whatsapp_chat_id,
        is_active=body.is_active,
        notes=body.notes,
        created_at=now,
        updated_at=now,
    )
    db.add(row)
    db.commit()
    return {"id": row.id}


@router.put("/group-maps/{map_id}")
def update_group_map(
    map_id: str,
    body: GroupMapIn,
    user: User = Depends(require_capture_access),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    row = db.get(WaGroupModuleMap, map_id)
    if not row:
        raise HTTPException(404, detail="Not found")
    row.group_name = body.group_name.strip()
    row.group_name_norm = _norm_group(body.group_name)
    row.target_module = body.target_module
    row.default_page = body.default_page
    row.whatsapp_chat_id = body.whatsapp_chat_id
    row.is_active = body.is_active
    row.notes = body.notes
    row.updated_at = datetime.utcnow()
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- inbox list / detail


@router.get("/inbox")
def list_inbox(
    module: Optional[str] = Query(None, description="jobs|accounts|customer|…"),
    status_filter: Optional[str] = Query(None, alias="status"),
    q: Optional[str] = Query(None),
    from_date: Optional[str] = Query(None, alias="from"),
    to_date: Optional[str] = Query(None, alias="to"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    try:
        from app.api.routes.whatsapp_capture import _maybe_purge

        _maybe_purge(db)
    except Exception:  # noqa: BLE001
        pass
    query = db.query(WaCapture)
    if module:
        mod = module.strip().lower()
        if mod in ("other", "others", "unassigned", "none"):
            query = query.filter(
                or_(
                    WaCapture.target_module.is_(None),
                    WaCapture.target_module == "",
                    WaCapture.target_module == "other",
                )
            )
        else:
            query = query.filter(WaCapture.target_module == mod)
    if status_filter and status_filter != "all":
        query = query.filter(WaCapture.status == status_filter)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            or_(
                WaCapture.sender_name.like(like),
                WaCapture.sender_phone.like(like),
                WaCapture.message_text.like(like),
                WaCapture.vehicle_no.like(like),
                WaCapture.chat_name.like(like),
            )
        )
    if from_date:
        try:
            query = query.filter(WaCapture.captured_at >= datetime.fromisoformat(from_date))
        except ValueError:
            pass
    if to_date:
        try:
            from datetime import timedelta

            query = query.filter(WaCapture.captured_at < datetime.fromisoformat(to_date) + timedelta(days=1))
        except ValueError:
            pass
    total = query.count()
    rows = query.order_by(WaCapture.captured_at.desc()).offset(skip).limit(limit).all()
    media_by: dict[str, list[WaCaptureMedia]] = {}
    ids = [c.id for c in rows]
    if ids:
        for m in db.query(WaCaptureMedia).filter(WaCaptureMedia.capture_id.in_(ids)).all():
            media_by.setdefault(m.capture_id, []).append(m)
    all_media = [m for ms in media_by.values() for m in ms]
    vault_rows = _vault_map(db, all_media)
    return {
        "items": [_inbox_capture_dict(c, media=media_by.get(c.id), vault_rows=vault_rows) for c in rows],
        "total": total,
    }


@router.get("/inbox/{capture_id}")
def get_inbox_item(
    capture_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    c = db.get(WaCapture, capture_id)
    if not c:
        raise HTTPException(404, detail="Capture not found")
    items = (
        db.query(WaCaptureItem)
        .filter(WaCaptureItem.capture_id == capture_id)
        .order_by(WaCaptureItem.sort_order.asc())
        .all()
    )
    media = (
        db.query(WaCaptureMedia)
        .filter(WaCaptureMedia.capture_id == capture_id)
        .order_by(WaCaptureMedia.sort_order.asc())
        .all()
    )
    return _inbox_capture_dict(c, items, media, _vault_map(db, media))


# ---------------------------------------------------------------- review save + submit


class ReviewItemIn(BaseModel):
    id: Optional[str] = None
    work_name: str = Field(..., min_length=1, max_length=512)
    category: Optional[str] = None
    qty: float = 1
    unit: Optional[str] = "pcs"
    rate: float = 0
    notes: Optional[str] = None
    source: Optional[str] = "manual"
    rate_memory_id: Optional[str] = None


class ReviewSaveIn(BaseModel):
    review_json: dict[str, Any] = Field(default_factory=dict)
    vehicle_no: Optional[str] = None
    suggested_page: Optional[str] = None
    target_module: Optional[str] = None
    items: list[ReviewItemIn] = Field(default_factory=list)


@router.put("/inbox/{capture_id}/review")
def save_review(
    capture_id: str,
    body: ReviewSaveIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    c = db.get(WaCapture, capture_id)
    if not c:
        raise HTTPException(404, detail="Capture not found")
    c.review_json = body.review_json
    if body.vehicle_no is not None:
        c.vehicle_no = body.vehicle_no
        c.vehicle_no_norm = _norm_vehicle(body.vehicle_no)
    if body.suggested_page is not None:
        c.suggested_page = body.suggested_page
    if body.target_module is not None:
        c.target_module = body.target_module
    c.updated_at = datetime.utcnow()

    db.query(WaCaptureItem).filter(WaCaptureItem.capture_id == capture_id).delete()
    now = datetime.utcnow()
    for i, it in enumerate(body.items):
        qty = Decimal(str(it.qty or 0))
        rate = Decimal(str(it.rate or 0))
        db.add(
            WaCaptureItem(
                id=it.id or str(uuid.uuid4()),
                capture_id=capture_id,
                sort_order=i,
                work_name=it.work_name,
                category=it.category,
                qty=qty,
                unit=it.unit or "pcs",
                rate=rate,
                amount=qty * rate,
                notes=it.notes,
                source=it.source or "manual",
                rate_memory_id=it.rate_memory_id,
                created_at=now,
                updated_at=now,
            )
        )
    db.commit()
    return get_inbox_item(capture_id, user, db)


class SubmitIn(BaseModel):
    mode: Literal["new", "addon"] = "new"
    target_module: str = Field(..., max_length=32)
    target_page: str = Field(..., max_length=64)
    vehicle_no: Optional[str] = None
    addon_record_ids: list[str] = Field(default_factory=list)
    payload: dict[str, Any] = Field(default_factory=dict)


@router.post("/inbox/{capture_id}/submit")
def submit_capture(
    capture_id: str,
    body: SubmitIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    """Queue approve into module. Actual CRM table writes can be wired per page later."""
    c = db.get(WaCapture, capture_id)
    if not c:
        raise HTTPException(404, detail="Capture not found")
    if body.mode == "addon" and not body.addon_record_ids:
        raise HTTPException(400, detail="addon_record_ids required for add-on mode")

    now = datetime.utcnow()
    sub_id = str(uuid.uuid4())
    vehicle = body.vehicle_no or c.vehicle_no
    sub = WaCaptureSubmission(
        id=sub_id,
        capture_id=capture_id,
        mode=body.mode,
        target_module=body.target_module,
        target_page=body.target_page,
        vehicle_no=vehicle,
        vehicle_no_norm=_norm_vehicle(vehicle),
        payload_json=body.payload or c.review_json or {},
        result_record_ids=body.addon_record_ids if body.mode == "addon" else [],
        status="queued",
        submitted_by=str(user.id),
        submitted_at=now,
    )
    db.add(sub)

    c.status = "approved"
    c.submit_mode = body.mode
    c.submitted_module = body.target_module
    c.submitted_page = body.target_page
    c.addon_record_ids = body.addon_record_ids or None
    if body.mode == "addon" and body.addon_record_ids:
        c.module_record_id = body.addon_record_ids[0]
    c.reviewed_by = str(user.id)
    c.reviewed_at = now
    c.updated_at = now
    # Frontend Dexie writers run first; this marks capture approved + submission applied
    written = (body.payload or {}).get("written") if isinstance(body.payload, dict) else None
    if written and written.get("id"):
        c.module_record_id = str(written.get("id"))
        sub.result_record_ids = list(sub.result_record_ids or []) + [str(written.get("id"))]
        sub.status = "applied"
        sub.applied_at = now
    else:
        sub.status = "queued"
    db.commit()

    return {
        "ok": True,
        "submission_id": sub_id,
        "status": sub.status,
        "module_record_id": c.module_record_id,
        "note": "Approved — CRM table write via frontend Dexie/sync",
    }


# ---------------------------------------------------------------- AI filter + rate memory → module inbox


@router.post("/analyze/process")
def process_ai_queue(
    limit: int = Query(10, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    """Drain analysis queue: AI filter + rate_list_memory match → module WhatsApp Data ready."""
    from app.services.whatsapp_ai_pipeline import process_queued_jobs

    return process_queued_jobs(db, limit=limit)


@router.post("/analyze/{capture_id}")
def analyze_one(
    capture_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    from app.services.whatsapp_ai_pipeline import analyze_capture_id

    out = analyze_capture_id(db, capture_id)
    if not out.get("ok"):
        raise HTTPException(404 if out.get("error") == "not found" else 502, detail=out.get("error") or "analyze failed")
    return out


# ---------------------------------------------------------------- helper: resolve group (for extension later)


@router.get("/resolve-group")
def resolve_group(
    name: str = Query(..., min_length=1),
    user: User = Depends(require_capture_access),
    db: Session = Depends(_db),
) -> dict[str, Any]:
    module, page = _resolve_module_from_group(db, name)
    return {"group_name": name, "target_module": module, "default_page": page}
