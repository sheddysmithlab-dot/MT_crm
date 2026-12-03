"""Legacy wrapper — WhatsApp media now lives in the 28-day file vault."""
from __future__ import annotations

from typing import Optional, Tuple

from app.db.session import SessionLocal
from app.services import file_vault as vault


def save_base64_media(
    *,
    capture_id: str,
    media_kind: str,
    b64: str,
    mime_type: Optional[str] = None,
    file_name: Optional[str] = None,
) -> Tuple[str, int, str]:
    db = SessionLocal()
    try:
        vault.ensure_schema(db)
        rec = vault.save_base64(
            db,
            b64,
            source="whatsapp",
            mime_type=mime_type,
            filename=file_name or f"wa-{media_kind}",
            owner_table="wa_captures",
            owner_id=capture_id,
        )
        db.commit()
        return rec.storage_path, int(rec.file_size or 0), rec.sha256 or ""
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
