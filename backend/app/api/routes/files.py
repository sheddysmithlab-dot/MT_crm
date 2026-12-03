"""Authenticated + public download for the 28-day CRM file vault."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import User
from app.db.session import get_db
from app.services import file_vault as vault

router = APIRouter()
public_router = APIRouter()


class FileUploadIn(BaseModel):
    filename: str = Field(default="file.bin", max_length=180)
    base64: str = Field(..., min_length=16)
    mime_type: Optional[str] = Field(default=None, max_length=128)
    source: str = Field(default="crm_upload", max_length=32)
    owner_table: Optional[str] = Field(default=None, max_length=64)
    owner_id: Optional[str] = Field(default=None, max_length=191)
    module: Optional[str] = Field(default=None, max_length=32)


def _db(db: Session = Depends(get_db)) -> Session:
    vault.ensure_schema(db)
    return db


def _file_response(row) -> Response:
    try:
        data = vault.read_bytes(row)
    except FileNotFoundError:
        raise HTTPException(status_code=410, detail="File expired or missing") from None
    filename = vault.safe_filename(row.original_name or "file")
    mime = row.mime_type or "application/octet-stream"
    inline = row.kind in ("image", "pdf")
    disposition = "inline" if inline else "attachment"
    permanent = vault.is_permanent_row(row)
    return Response(
        content=data,
        media_type=mime,
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "Cache-Control": "public, max-age=86400" if permanent else "private, max-age=3600",
            "X-File-Expires": "permanent" if permanent else (row.expires_at.isoformat() + "Z" if row.expires_at else ""),
        },
    )


def _branding_response(db: Session, name: str, profile_id: Optional[str] = None) -> Response:
    vault.ensure_schema(db)
    vault.ensure_branding(db)
    row = vault.get_branding(db, name, profile_id)
    if row:
        return _file_response(row)
    stems = []
    if name == "logo":
        stems = ["logo", "branding-company-logo"]
    elif name == "header":
        stems = ["header", "branding-header"]
    elif name == "profile" and profile_id:
        stems = [
            vault.branding_id_for("profile", "meta", profile_id),
            f"profile-{profile_id}",
        ]
    for stem in stems:
        disk = vault.read_branding_disk(stem)
        if not disk:
            continue
        data, mime, filename = disk
        return Response(
            content=data,
            media_type=mime,
            headers={
                "Content-Disposition": f'inline; filename="{filename}"',
                "Cache-Control": "public, max-age=86400",
                "X-File-Expires": "permanent",
            },
        )
    raise HTTPException(status_code=404, detail="Branding image not found")


@router.post("", status_code=status.HTTP_201_CREATED)
def upload_file(body: FileUploadIn, db: Session = Depends(_db), user: User = Depends(get_current_user)):
    vault.ensure_schema(db)
    try:
        row = vault.save_base64(
            db,
            body.base64,
            source=body.source or "crm_upload",
            mime_type=body.mime_type,
            filename=body.filename,
            owner_table=body.owner_table,
            owner_id=body.owner_id,
            module=body.module,
            created_by=getattr(user, "id", None),
        )
        db.commit()
        db.refresh(row)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Upload failed: {exc}") from exc
    return {"ok": True, **vault.file_ref(row)}


@router.get("/stats")
def file_stats(db: Session = Depends(_db), _user: User = Depends(get_current_user)):
    return vault.stats(db)


@router.post("/prune")
def prune_now(db: Session = Depends(_db), _user: User = Depends(get_current_user)):
    return {"ok": True, **vault.prune_expired(db)}


@router.get("/{file_id}")
def download_file(file_id: str, db: Session = Depends(_db), _user: User = Depends(get_current_user)):
    row = vault.get_active(db, file_id=file_id)
    if not row:
        raise HTTPException(status_code=404, detail="File not found or expired (28 days)")
    return _file_response(row)


@public_router.get("/files/{token}")
def public_download(token: str, db: Session = Depends(_db)):
    token = str(token or "").strip()
    if not token or len(token) > 80:
        raise HTTPException(status_code=404, detail="Not found")
    row = vault.get_active(db, token=token)
    if not row:
        raise HTTPException(status_code=404, detail="File not found or expired (28 days)")
    return _file_response(row)


@public_router.get("/branding/logo")
def branding_logo(db: Session = Depends(_db)):
    return _branding_response(db, "logo")


@public_router.get("/branding/header")
def branding_header(db: Session = Depends(_db)):
    return _branding_response(db, "header")


@public_router.get("/branding/profile/{profile_id}")
def branding_profile(profile_id: str, db: Session = Depends(_db)):
    profile_id = str(profile_id or "").strip()
    if not profile_id or len(profile_id) > 191:
        raise HTTPException(status_code=404, detail="Not found")
    return _branding_response(db, "profile", profile_id)
