"""Upload job PDFs (estimate / labour_bill / invoice) + public WhatsApp download links."""
from __future__ import annotations

import base64
import re
import secrets
import uuid
from datetime import datetime, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models_estimate_pdf import EstimatePdf
from app.db.session import get_db
from app.services import file_vault as vault

router = APIRouter()
public_router = APIRouter()

MAX_PDF_BYTES = 8 * 1024 * 1024  # 8 MB
DOC_TYPES = ("estimate", "labour_bill", "invoice")


class EstimatePdfUploadIn(BaseModel):
    filename: str = Field(default="estimate.pdf", max_length=180)
    base64: str = Field(..., min_length=16)
    doc_type: Literal["estimate", "labour_bill", "invoice"] = "estimate"
    vehicle_no: Optional[str] = Field(default=None, max_length=64)
    party_name: Optional[str] = Field(default=None, max_length=255)
    estimate_id: Optional[str] = Field(default=None, max_length=36)
    reference_id: Optional[str] = Field(default=None, max_length=36)
    phone: Optional[str] = Field(default=None, max_length=32)


def _safe_filename(name: str) -> str:
    cleaned = re.sub(r"[^\w.\- +()\[\]]+", "_", str(name or "document.pdf")).strip(" ._")
    if not cleaned.lower().endswith(".pdf"):
        cleaned = f"{cleaned or 'document'}.pdf"
    return cleaned[:180]


def _decode_pdf(b64: str) -> bytes:
    raw = str(b64 or "").strip()
    if "," in raw and raw.lower().startswith("data:"):
        raw = raw.split(",", 1)[1]
    try:
        data = base64.b64decode(raw, validate=False)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=f"Invalid PDF base64: {exc}") from exc
    if not data:
        raise HTTPException(status_code=400, detail="Empty PDF")
    if len(data) > MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail="PDF too large (max 8 MB)")
    if not data.startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="File is not a PDF")
    return data


def _public_download_url(request: Request, token: str) -> str:
    # Prefer public CRM origin from reverse proxy; fall back to request base.
    forwarded = (request.headers.get("x-forwarded-proto") or request.url.scheme or "https").split(",")[0].strip()
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
    if host:
        return f"{forwarded}://{host}/api/public/estimate-pdfs/{token}"
    return str(request.base_url).rstrip("/") + f"/api/public/estimate-pdfs/{token}"


def _store_pdf_bytes(db: Session, row: EstimatePdf, content: bytes, filename: str) -> None:
    """Keep PDF bytes on disk (28-day vault). MySQL only stores vault_id + empty content."""
    vault.ensure_schema(db)
    rec = vault.save_bytes(
        db,
        content,
        source="estimate_pdf",
        mime_type="application/pdf",
        filename=filename,
        owner_table="crm_estimate_pdfs",
        owner_id=row.id,
        module="jobs",
    )
    if hasattr(row, "vault_id"):
        row.vault_id = rec.id
    if hasattr(row, "expires_at"):
        row.expires_at = rec.expires_at
    try:
        row.content = None
    except Exception:  # noqa: BLE001
        row.content = b""


def _apply_pdf_fields(
    db: Session,
    row: EstimatePdf,
    *,
    content: bytes,
    filename: str,
    doc_type: str,
    ref: str | None,
    body: EstimatePdfUploadIn,
    now: datetime,
) -> None:
    row.filename = filename
    row.vehicle_no = (body.vehicle_no or "").strip()[:64] or None
    row.party_name = (body.party_name or "").strip()[:255] or None
    row.estimate_id = (body.estimate_id or "").strip()[:36] or (ref if doc_type == "estimate" else None)
    row.phone = (body.phone or "").strip()[:32] or None
    row.mime_type = "application/pdf"
    row.file_size = len(content)
    row.updated_at = now
    if hasattr(row, "doc_type"):
        row.doc_type = doc_type
    if hasattr(row, "reference_id"):
        row.reference_id = ref
    _store_pdf_bytes(db, row, content, filename)


def _pdf_expired(row: EstimatePdf, now: datetime) -> bool:
    if getattr(row, "expires_at", None) and row.expires_at <= now:
        return True
    if row.created_at and row.created_at + timedelta(days=vault.TTL_DAYS) <= now:
        return True
    return False


def _load_pdf_bytes(db: Session, row: EstimatePdf) -> Optional[bytes]:
    vid = getattr(row, "vault_id", None)
    if vid:
        rec = vault.get_active(db, file_id=vid)
        if rec:
            try:
                return vault.read_bytes(rec)
            except FileNotFoundError:
                return None
    if row.content:
        return bytes(row.content)
    return None


@router.post("", status_code=status.HTTP_201_CREATED)
def upload_estimate_pdf(
    body: EstimatePdfUploadIn,
    request: Request,
    db: Session = Depends(get_db),
    _user=Depends(get_current_user),
):
    vault.ensure_schema(db)
    content = _decode_pdf(body.base64)
    doc_type = body.doc_type if body.doc_type in DOC_TYPES else "estimate"
    ref = (body.reference_id or body.estimate_id or "").strip()[:36] or None
    filename = _safe_filename(body.filename)
    now = datetime.utcnow()

    # Same filename = one server file. Later sends update that row (same download link).
    existing = (
        db.query(EstimatePdf)
        .filter(EstimatePdf.filename == filename, EstimatePdf.deleted_at.is_(None))
        .order_by(EstimatePdf.created_at.asc())
        .all()
    )
    if existing:
        row = existing[0]
        _apply_pdf_fields(db, row, content=content, filename=filename, doc_type=doc_type, ref=ref, body=body, now=now)
        for extra in existing[1:]:
            extra.deleted_at = now
            extra.updated_at = now
        db.commit()
        db.refresh(row)
        updated = True
    else:
        kwargs = {
            "id": str(uuid.uuid4()),
            "token": secrets.token_urlsafe(24),
            "filename": filename,
            "vehicle_no": (body.vehicle_no or "").strip()[:64] or None,
            "party_name": (body.party_name or "").strip()[:255] or None,
            "estimate_id": (body.estimate_id or "").strip()[:36] or (ref if doc_type == "estimate" else None),
            "phone": (body.phone or "").strip()[:32] or None,
            "mime_type": "application/pdf",
            "file_size": len(content),
            "content": None,
            "created_at": now,
            "updated_at": now,
            "expires_at": now + timedelta(days=vault.TTL_DAYS),
        }
        try:
            kwargs["doc_type"] = doc_type
            kwargs["reference_id"] = ref
            row = EstimatePdf(**kwargs)
            db.add(row)
            db.flush()
            _store_pdf_bytes(db, row, content, filename)
            db.commit()
            db.refresh(row)
        except Exception:  # noqa: BLE001
            db.rollback()
            kwargs.pop("doc_type", None)
            kwargs.pop("reference_id", None)
            kwargs.pop("expires_at", None)
            kwargs["content"] = b""
            row = EstimatePdf(**kwargs)
            db.add(row)
            try:
                db.flush()
                _store_pdf_bytes(db, row, content, filename)
            except Exception:  # noqa: BLE001
                row.content = content
            db.commit()
            db.refresh(row)
        updated = False

    download_url = _public_download_url(request, row.token)
    return {
        "ok": True,
        "updated": updated,
        "id": row.id,
        "token": row.token,
        "filename": row.filename,
        "doc_type": getattr(row, "doc_type", doc_type),
        "file_size": row.file_size,
        "download_url": download_url,
        "download_path": f"/api/public/estimate-pdfs/{row.token}",
    }


@public_router.get("/estimate-pdfs/{token}")
def download_estimate_pdf(token: str, db: Session = Depends(get_db)):
    token = str(token or "").strip()
    if not token or len(token) > 80:
        raise HTTPException(status_code=404, detail="Not found")
    now = datetime.utcnow()
    row = (
        db.query(EstimatePdf)
        .filter(EstimatePdf.token == token, EstimatePdf.deleted_at.is_(None))
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="PDF not found")
    if _pdf_expired(row, now):
        raise HTTPException(status_code=410, detail="PDF expired (kept 28 days)")
    data = _load_pdf_bytes(db, row)
    if not data:
        raise HTTPException(status_code=404, detail="PDF not found")
    filename = _safe_filename(row.filename or "estimate.pdf")
    return Response(
        content=data,
        media_type=row.mime_type or "application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "no-cache, must-revalidate",
        },
    )
