"""One disk folder for CRM files (images / voice / PDF / docs). JSON stays in MySQL.

Files expire after FILE_VAULT_TTL_DAYS (default 28) so Hostinger MySQL is not filled
with LONGBLOB / base64. Metadata lives in crm_file_vault.
"""
from __future__ import annotations

import base64
import hashlib
import os
import re
import secrets
import shutil
import threading
import time
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.models_file_vault import FileVault
from app.db.session import SessionLocal

TTL_DAYS = int(os.getenv("FILE_VAULT_TTL_DAYS", "28"))
MAX_BYTES = int(os.getenv("FILE_VAULT_MAX_BYTES", str(12 * 1024 * 1024)))
MIN_OFFLOAD_BYTES = 6 * 1024
JSON_SKIP_EXT = {".json", ".geojson"}
JSON_SKIP_MIME = {"application/json", "text/json", "application/geo+json"}

_BACKEND_ROOT = Path(__file__).resolve().parents[2]
UPLOAD_ROOT = Path(os.getenv("FILE_VAULT_ROOT", str(_BACKEND_ROOT / "uploads")))
VAULT_DIR = UPLOAD_ROOT / "file_vault"
BRANDING_DIR = UPLOAD_ROOT / "branding"
PERMANENT_EXPIRES = datetime(2099, 12, 31)
BRANDING_SOURCE = "branding"
# Field names that stay on the VPS forever (company logo / header / profile photo).
BRANDING_HINTS = {
    "logo": "logo",
    "companylogo": "logo",
    "company_logo": "logo",
    "header": "header",
    "headerimage": "header",
    "header_image": "header",
    "photo": "profile",
    "profilephoto": "profile",
    "profile_photo": "profile",
    "imagedata": "profile",
    "image_data": "profile",
    "userimage": "profile",
    "user_image": "profile",
    "avatar": "profile",
}
BRANDING_OWNER_TABLES = frozenset({"", "meta", "profiles", "users", "settings", "branding"})
BRANDING_FILENAMES = frozenset({
    "logo.png", "logo.jpg", "logo.jpeg", "logo.webp", "logo.gif",
    "header.png", "header.jpg", "header.jpeg", "header.webp",
    "photo.png", "photo.jpg", "photo.jpeg", "photo.webp",
    "imagedata.png", "imagedata.jpg", "imagedata.jpeg", "imagedata.webp",
    "avatar.png", "avatar.jpg", "avatar.jpeg", "avatar.webp",
})

DATA_URI_RE = re.compile(r"^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$", re.I | re.S)
_schema_lock = threading.Lock()
_schema_ready = False
_prune_started = False


def vault_dir() -> Path:
    VAULT_DIR.mkdir(parents=True, exist_ok=True)
    return VAULT_DIR


def branding_dir() -> Path:
    BRANDING_DIR.mkdir(parents=True, exist_ok=True)
    return BRANDING_DIR


def is_permanent_row(row: FileVault) -> bool:
    if (row.source or "") == BRANDING_SOURCE:
        return True
    if row.expires_at and row.expires_at.year >= 2099:
        return True
    rel = str(row.storage_path or "").replace("\\", "/")
    return rel.startswith("branding/")


def _hint_key(name: Optional[str]) -> str:
    return re.sub(r"[^a-z0-9]", "", (name or "").lower())


def branding_kind(hint_name: str = "", owner_table: str = "", filename: str = "") -> Optional[str]:
    """Company logo / header / profile photo — never 28-day TTL."""
    table = (owner_table or "").lower()
    kind = BRANDING_HINTS.get(_hint_key(hint_name)) or BRANDING_HINTS.get(_hint_key(Path(filename or "").stem))
    if not kind:
        return None
    if kind == "logo":
        return "logo"
    if kind == "header":
        return "header"
    if table in BRANDING_OWNER_TABLES or not table:
        return "profile"
    return None


def branding_id_for(kind: str, owner_table: str = "", owner_id: str = "") -> str:
    if kind == "logo":
        return "branding-company-logo"
    if kind == "header":
        return "branding-header"
    digest = hashlib.md5(f"{owner_table}:{owner_id}".encode("utf-8")).hexdigest()[:18]
    return f"branding-p-{digest}"[:36]


def branding_public_url(kind: str, owner_id: Optional[str] = None) -> str:
    if kind == "logo":
        return "/api/public/branding/logo"
    if kind == "header":
        return "/api/public/branding/header"
    return f"/api/public/branding/profile/{owner_id or 'user'}"


def ttl_delta() -> timedelta:
    return timedelta(days=max(1, TTL_DAYS))


def _utcnow() -> datetime:
    return datetime.utcnow()


def _safe_name(name: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", name or "file")
    return (clean[:120] or "file").strip("._") or "file"


safe_filename = _safe_name


def kind_from(mime: Optional[str], filename: Optional[str]) -> str:
    mime_l = (mime or "").lower()
    ext = Path(filename or "").suffix.lower()
    if mime_l.startswith("image/") or ext in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic"}:
        return "image"
    if mime_l.startswith("audio/") or ext in {".ogg", ".opus", ".mp3", ".wav", ".m4a"}:
        return "voice"
    if mime_l.startswith("video/") or ext in {".mp4", ".webm", ".mov"}:
        return "video"
    if "pdf" in mime_l or ext == ".pdf":
        return "pdf"
    return "document"


def is_json_file(mime: Optional[str], filename: Optional[str]) -> bool:
    mime_l = (mime or "").lower().split(";")[0].strip()
    ext = Path(filename or "").suffix.lower()
    return ext in JSON_SKIP_EXT or mime_l in JSON_SKIP_MIME


def _ext_for(mime: Optional[str], filename: Optional[str]) -> str:
    suffix = Path(filename or "").suffix.lower()
    if suffix and suffix not in JSON_SKIP_EXT and len(suffix) <= 8:
        return suffix
    mime_l = (mime or "").lower()
    mapping = {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
        "application/pdf": ".pdf",
        "audio/ogg": ".ogg",
        "audio/opus": ".ogg",
        "audio/mpeg": ".mp3",
        "audio/wav": ".wav",
        "video/mp4": ".mp4",
        "video/webm": ".webm",
    }
    return mapping.get(mime_l, ".bin")


def decode_base64(raw: str) -> bytes:
    text = (raw or "").strip()
    if "," in text and text.lower().startswith("data:"):
        text = text.split(",", 1)[1]
    text = re.sub(r"\s+", "", text)
    return base64.b64decode(text, validate=False)


def absolute_path(rel: str) -> Path:
    rel_n = str(rel or "").replace("\\", "/").lstrip("/")
    root = UPLOAD_ROOT.resolve()
    path = (root / rel_n).resolve()
    if root != path and root not in path.parents:
        raise ValueError("Invalid storage path")
    return path


def public_url(token: str) -> str:
    """Same-origin path so Hostinger /api bridge can stream the file."""
    return f"/api/public/files/{token}"


def auth_url(file_id: str) -> str:
    return f"/api/files/{file_id}"


def row_public_url(row: FileVault) -> str:
    if is_permanent_row(row):
        if row.id == "branding-company-logo":
            return branding_public_url("logo")
        if row.id == "branding-header":
            return branding_public_url("header")
        if str(row.id or "").startswith("branding-p-"):
            return branding_public_url("profile", row.owner_id)
    return public_url(row.token)


def file_ref(row: FileVault) -> dict[str, Any]:
    permanent = is_permanent_row(row)
    return {
        "_vault": True,
        "id": row.id,
        "token": row.token,
        "url": row_public_url(row),
        "authUrl": auth_url(row.id),
        "name": row.original_name,
        "mime": row.mime_type,
        "kind": row.kind,
        "size": row.file_size,
        "permanent": permanent,
        "expiresAt": None if permanent else (f"{row.expires_at.isoformat()}Z" if row.expires_at else None),
    }


def save_bytes(
    db: Session,
    data: bytes,
    *,
    source: str,
    mime_type: Optional[str] = None,
    filename: Optional[str] = None,
    owner_table: Optional[str] = None,
    owner_id: Optional[str] = None,
    module: Optional[str] = None,
    created_by: Optional[str] = None,
    token: Optional[str] = None,
    reuse_id: Optional[str] = None,
    permanent: bool = False,
    branding_id: Optional[str] = None,
    ttl_days: Optional[int] = None,
) -> FileVault:
    if is_json_file(mime_type, filename):
        raise ValueError("JSON is stored in the database, not the file vault")
    if not data:
        raise ValueError("Empty file")
    if len(data) > MAX_BYTES:
        raise ValueError(f"File too large (max {MAX_BYTES} bytes)")

    now = _utcnow()
    digest = hashlib.sha256(data).hexdigest()
    ext = _ext_for(mime_type, filename)
    keep_forever = permanent or bool(branding_id) or source == BRANDING_SOURCE
    file_id = (branding_id or reuse_id or str(uuid.uuid4()))[:36]
    if keep_forever:
        branding_dir()
        rel = f"branding/{file_id}{ext}"
        expires = PERMANENT_EXPIRES
        src = BRANDING_SOURCE
    else:
        stamp = now.strftime("%Y/%m/%d")
        rel = f"file_vault/{stamp}/{file_id[:2]}/{file_id}{ext}"
        days = int(ttl_days) if ttl_days else 0
        expires = now + (timedelta(days=max(1, days)) if days else ttl_delta())
        src = (source or "crm_upload")[:32]

    dest = absolute_path(rel)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)

    existing = db.query(FileVault).filter(FileVault.id == file_id).first()
    if existing:
        if existing.storage_path and existing.storage_path != rel:
            _unlink(existing.storage_path)
        existing.token = existing.token or (token or secrets.token_urlsafe(24))[:64]
        existing.source = src
        existing.kind = kind_from(mime_type, filename)
        existing.mime_type = (mime_type or "")[:128] or None
        existing.original_name = _safe_name(filename or f"file{ext}")
        existing.storage_path = rel
        existing.file_size = len(data)
        existing.sha256 = digest
        existing.owner_table = (owner_table or existing.owner_table or "")[:64] or None
        existing.owner_id = str(owner_id)[:191] if owner_id else existing.owner_id
        existing.module = (module or existing.module or "")[:32] or None
        existing.created_by = (created_by or existing.created_by or "")[:191] or None
        existing.expires_at = expires
        existing.deleted_at = None
        db.flush()
        return existing

    row = FileVault(
        id=file_id,
        token=(token or secrets.token_urlsafe(24))[:64],
        source=src,
        kind=kind_from(mime_type, filename),
        mime_type=(mime_type or "")[:128] or None,
        original_name=_safe_name(filename or f"file{ext}"),
        storage_path=rel,
        file_size=len(data),
        sha256=digest,
        owner_table=(owner_table or "")[:64] or None,
        owner_id=str(owner_id)[:191] if owner_id else None,
        module=(module or "")[:32] or None,
        created_by=(created_by or "")[:191] or None,
        created_at=now,
        expires_at=expires,
    )
    db.add(row)
    db.flush()
    return row


def save_base64(db: Session, b64: str, **kwargs) -> FileVault:
    return save_bytes(db, decode_base64(b64), **kwargs)


def get_active(db: Session, *, file_id: Optional[str] = None, token: Optional[str] = None) -> Optional[FileVault]:
    now = _utcnow()
    q = db.query(FileVault).filter(FileVault.deleted_at.is_(None), FileVault.expires_at > now)
    if file_id:
        q = q.filter(FileVault.id == file_id)
    elif token:
        q = q.filter(FileVault.token == token)
    else:
        return None
    return q.first()


def read_bytes(row: FileVault) -> bytes:
    path = absolute_path(row.storage_path)
    if not path.is_file():
        raise FileNotFoundError("File missing on disk")
    return path.read_bytes()


def _unlink(rel: str) -> None:
    try:
        path = absolute_path(rel)
        if path.is_file():
            path.unlink()
            parent = path.parent
            for _ in range(4):
                if parent == vault_dir() or not parent.exists():
                    break
                try:
                    parent.rmdir()
                except OSError:
                    break
                parent = parent.parent
    except Exception:  # noqa: BLE001
        pass


def soft_delete_ids(
    db: Session,
    vault_ids: list[str],
    *,
    now: Optional[datetime] = None,
) -> int:
    """Soft-delete vault rows by id (used when WhatsApp captures age out)."""
    ids = [vid for vid in (vault_ids or []) if vid]
    if not ids:
        return 0
    stamp = now or _utcnow()
    removed = 0
    rows = (
        db.query(FileVault)
        .filter(FileVault.id.in_(ids), FileVault.deleted_at.is_(None))
        .all()
    )
    for row in rows:
        if is_permanent_row(row):
            continue
        _unlink(row.storage_path)
        row.deleted_at = stamp
        removed += 1
    return removed


def prune_expired(db: Session, now: Optional[datetime] = None) -> dict[str, int]:
    """Delete expired vault files + empty leftover LONGBLOB estimate PDFs."""
    stamp = now or _utcnow()
    removed = 0
    rows = (
        db.query(FileVault)
        .filter(
            FileVault.deleted_at.is_(None),
            FileVault.expires_at <= stamp,
            FileVault.source != BRANDING_SOURCE,
        )
        .limit(400)
        .all()
    )
    ids = []
    for row in rows:
        if is_permanent_row(row):
            continue
        _unlink(row.storage_path)
        row.deleted_at = stamp
        removed += 1
        ids.append(row.id)
    pdf_cleared = 0
    try:
        for vid in ids:
            res = db.execute(
                text(
                    """
                    UPDATE crm_estimate_pdfs
                    SET content = NULL, deleted_at = COALESCE(deleted_at, :now), updated_at = :now
                    WHERE vault_id = :vid AND deleted_at IS NULL
                    """
                ),
                {"now": stamp, "vid": vid},
            )
            pdf_cleared += res.rowcount or 0
        res2 = db.execute(
            text(
                """
                UPDATE crm_estimate_pdfs
                SET content = NULL, deleted_at = COALESCE(deleted_at, :now), updated_at = :now
                WHERE deleted_at IS NULL
                  AND created_at IS NOT NULL
                  AND created_at < :cutoff
                  AND (vault_id IS NULL OR vault_id = '')
                """
            ),
            {"now": stamp, "cutoff": stamp - ttl_delta()},
        )
        pdf_cleared += res2.rowcount or 0
    except Exception:  # noqa: BLE001
        pass
    db.commit()
    orphans = _prune_orphan_dirs(stamp)
    return {"files": removed, "estimate_pdfs": pdf_cleared, "orphan_files": orphans}


def _prune_orphan_dirs(stamp: datetime) -> int:
    """Remove leftover files on disk older than TTL even if metadata was lost."""
    n = 0
    cutoff = time.time() - ttl_delta().total_seconds()
    for root in (vault_dir(), UPLOAD_ROOT / "wa_media"):
        if not root.exists():
            continue
        for path in root.rglob("*"):
            if not path.is_file():
                continue
            try:
                if path.stat().st_mtime < cutoff:
                    path.unlink()
                    n += 1
            except OSError:
                pass
    return n


def ensure_schema(db: Optional[Session] = None) -> None:
    global _schema_ready
    if _schema_ready:
        return
    with _schema_lock:
        if _schema_ready:
            return
        own = db is None
        session = db or SessionLocal()
        try:
            session.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS crm_file_vault (
                      id             VARCHAR(36)  NOT NULL PRIMARY KEY,
                      token          VARCHAR(64)  NOT NULL,
                      source         VARCHAR(32)  NOT NULL,
                      kind           VARCHAR(16)  NOT NULL,
                      mime_type      VARCHAR(128) NULL,
                      original_name  VARCHAR(255) NULL,
                      storage_path   VARCHAR(512) NOT NULL,
                      file_size      INT          DEFAULT 0,
                      sha256         VARCHAR(64)  NULL,
                      owner_table    VARCHAR(64)  NULL,
                      owner_id       VARCHAR(191) NULL,
                      module         VARCHAR(32)  NULL,
                      created_by     VARCHAR(191) NULL,
                      created_at     DATETIME     NOT NULL,
                      expires_at     DATETIME     NOT NULL,
                      deleted_at     DATETIME     NULL,
                      UNIQUE KEY uq_file_vault_token (token),
                      KEY ix_file_vault_expires (expires_at, deleted_at),
                      KEY ix_file_vault_owner (owner_table, owner_id),
                      KEY ix_file_vault_source (source, created_at),
                      KEY ix_file_vault_sha (sha256)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
                    """
                )
            )
            session.commit()
            alters = [
                "ALTER TABLE crm_estimate_pdfs ADD COLUMN vault_id VARCHAR(36) NULL",
                "ALTER TABLE crm_estimate_pdfs ADD COLUMN expires_at DATETIME NULL",
                "ALTER TABLE crm_estimate_pdfs ADD COLUMN doc_type VARCHAR(32) NULL DEFAULT 'estimate'",
                "ALTER TABLE crm_estimate_pdfs ADD COLUMN reference_id VARCHAR(36) NULL",
                "ALTER TABLE crm_estimate_pdfs MODIFY content LONGBLOB NULL",
                "ALTER TABLE wa_capture_media ADD COLUMN vault_id VARCHAR(36) NULL",
            ]
            for stmt in alters:
                try:
                    session.execute(text(stmt))
                    session.commit()
                except Exception:  # noqa: BLE001
                    session.rollback()
            _schema_ready = True
        except Exception:  # noqa: BLE001
            session.rollback()
        finally:
            if own:
                session.close()


def _move_to_branding(row: FileVault) -> None:
    rel = str(row.storage_path or "").replace("\\", "/")
    if rel.startswith("branding/"):
        return
    src = absolute_path(row.storage_path)
    ext = Path(rel).suffix or _ext_for(row.mime_type, row.original_name)
    dest_rel = f"branding/{row.id}{ext}"
    dest = absolute_path(dest_rel)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if src.is_file():
        shutil.copy2(src, dest)
        try:
            src.unlink()
        except OSError:
            pass
    elif not dest.is_file():
        return
    row.storage_path = dest_rel


def promote_branding_rows(db: Session) -> int:
    """Keep already-saved logo/photo/header files on disk forever."""
    n = 0
    rows = (
        db.query(FileVault)
        .filter(FileVault.deleted_at.is_(None), FileVault.source != BRANDING_SOURCE)
        .limit(800)
        .all()
    )
    for row in rows:
        name = (row.original_name or "").lower()
        kind = branding_kind(Path(name).stem, row.owner_table or "", name)
        if not kind and name not in BRANDING_FILENAMES:
            continue
        try:
            _move_to_branding(row)
            row.source = BRANDING_SOURCE
            row.expires_at = PERMANENT_EXPIRES
            n += 1
        except Exception:  # noqa: BLE001
            pass
    if n:
        db.commit()
    return n


def register_disk_branding(db: Session, path: Path, branding_id: str, kind: str) -> Optional[FileVault]:
    if not path.is_file():
        return None
    existing = db.query(FileVault).filter(FileVault.id == branding_id, FileVault.deleted_at.is_(None)).first()
    if existing:
        return existing
    mime = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
    }.get(path.suffix.lower(), "image/png")
    row = save_bytes(
        db,
        path.read_bytes(),
        source=BRANDING_SOURCE,
        mime_type=mime,
        filename=path.name,
        owner_table="branding",
        owner_id=kind,
        module="settings",
        permanent=True,
        branding_id=branding_id,
    )
    db.commit()
    return row


def ensure_branding(db: Optional[Session] = None) -> None:
    branding_dir()
    own = db is None
    session = db or SessionLocal()
    try:
        promote_branding_rows(session)
        register_disk_branding(session, branding_dir() / "header.png", "branding-header", "header")
        register_disk_branding(session, branding_dir() / "logo.png", "branding-company-logo", "logo")
    except Exception as exc:  # noqa: BLE001
        print(f"[file-vault] branding ensure skipped: {exc}")
        try:
            session.rollback()
        except Exception:  # noqa: BLE001
            pass
    finally:
        if own:
            session.close()


def get_branding(db: Session, name: str, profile_id: Optional[str] = None) -> Optional[FileVault]:
    key = (name or "").strip().lower()
    if key == "logo":
        return db.query(FileVault).filter(FileVault.id == "branding-company-logo", FileVault.deleted_at.is_(None)).first()
    if key == "header":
        return db.query(FileVault).filter(FileVault.id == "branding-header", FileVault.deleted_at.is_(None)).first()
    if key == "profile" and profile_id:
        row = (
            db.query(FileVault)
            .filter(
                FileVault.source == BRANDING_SOURCE,
                FileVault.deleted_at.is_(None),
                FileVault.owner_id == profile_id,
            )
            .order_by(FileVault.created_at.desc())
            .first()
        )
        if row:
            return row
        bid = branding_id_for("profile", "meta", profile_id)
        return db.query(FileVault).filter(FileVault.id == bid, FileVault.deleted_at.is_(None)).first()
    return None


def read_branding_disk(stem: str) -> Optional[tuple[bytes, str, str]]:
    folder = branding_dir()
    matches = [p for p in folder.glob(f"{stem}.*") if p.is_file()]
    if not matches:
        exact = folder / stem
        if exact.is_file():
            matches = [exact]
    if not matches:
        return None
    path = matches[0]
    mime = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
    }.get(path.suffix.lower(), "application/octet-stream")
    return path.read_bytes(), mime, path.name


def start_prune_loop() -> None:
    global _prune_started
    if _prune_started:
        return
    _prune_started = True

    def _run() -> None:
        time.sleep(20)
        while True:
            session = SessionLocal()
            try:
                ensure_schema(session)
                prune_expired(session)
            except Exception as exc:  # noqa: BLE001
                print(f"[file-vault] prune skipped: {exc}")
            finally:
                session.close()
            time.sleep(3600)

    threading.Thread(target=_run, name="file-vault-prune", daemon=True).start()


BUG_SCREENSHOT_TTL_DAYS = 7


def offload_bug_screenshot(db: Session, payload: dict[str, Any], *, owner_id: str) -> dict[str, Any]:
    """Store a bug-report image in the shared file vault for 7 days. The report row keeps only the URL."""
    ensure_schema(db)
    data = dict(payload or {})
    shot = data.get("screenshot")
    if not isinstance(shot, str) or not shot.startswith("data:image/") or len(shot) < 80:
        return data
    match = DATA_URI_RE.match(shot)
    mime = ((match.group(1) if match else "") or "image/jpeg").split(";")[0].strip() or "image/jpeg"
    filename = str(data.get("image_name") or "screenshot.jpg")[:180]
    row = save_base64(
        db,
        shot,
        source="bug_report",
        mime_type=mime,
        filename=filename,
        owner_table="bug_reports",
        owner_id=owner_id,
        module="bug_reports",
        created_by=str(data.get("reporter_id") or "") or None,
        ttl_days=BUG_SCREENSHOT_TTL_DAYS,
    )
    data["screenshot"] = public_url(row.token)
    data["screenshot_vault_id"] = row.id
    data["screenshot_expires_at"] = f"{row.expires_at.isoformat()}Z" if row.expires_at else None
    return data


def migrate_bug_report_images(db: Session) -> int:
    """Move screenshots already saved inside bug-report rows into the 7-day file vault."""
    import json

    ensure_schema(db)
    rows = db.execute(
        text("SELECT id, screenshot, image_name, reporter_id, data_json FROM crm_bug_reports")
    ).mappings().all()
    moved = 0
    now = _utcnow()
    for row in rows:
        extra: Any = row["data_json"]
        if isinstance(extra, str):
            try:
                extra = json.loads(extra)
            except Exception:  # noqa: BLE001
                extra = {}
        if not isinstance(extra, dict):
            extra = {}
        shot = row["screenshot"] if isinstance(row["screenshot"], str) and row["screenshot"].startswith("data:image/") else ""
        if not shot:
            nested = extra.get("screenshot")
            shot = nested if isinstance(nested, str) and nested.startswith("data:image/") else ""
        if not shot:
            continue
        updated = offload_bug_screenshot(
            db,
            {
                "screenshot": shot,
                "image_name": row["image_name"] or extra.get("image_name") or "screenshot.jpg",
                "reporter_id": row["reporter_id"] or extra.get("reporter_id") or "",
            },
            owner_id=str(row["id"]),
        )
        extra["screenshot"] = updated["screenshot"]
        extra["screenshot_vault_id"] = updated.get("screenshot_vault_id")
        extra["screenshot_expires_at"] = updated.get("screenshot_expires_at")
        db.execute(
            text(
                """
                UPDATE crm_bug_reports
                SET screenshot = :url,
                    image_name = COALESCE(NULLIF(image_name, ''), :name),
                    data_json = :doc,
                    updated_at = :now
                WHERE id = :id
                """
            ),
            {
                "url": updated["screenshot"],
                "name": str(extra.get("image_name") or "screenshot.jpg")[:255],
                "doc": json.dumps(extra, ensure_ascii=False),
                "now": now,
                "id": row["id"],
            },
        )
        moved += 1
    if moved:
        db.commit()
    return moved


def offload_payload_files(
    db: Session,
    payload: dict[str, Any],
    *,
    owner_table: str,
    owner_id: str,
    created_by: Optional[str] = None,
    module: Optional[str] = None,
) -> dict[str, Any]:
    """Pull image/PDF/voice bytes out of a CRM JSON payload. JSON files are left as-is."""
    ensure_schema(db)

    def walk(value: Any, hint_name: str = "") -> Any:
        if isinstance(value, str):
            return _maybe_offload_string(db, value, hint_name, owner_table, owner_id, created_by, module)
        if isinstance(value, dict):
            if value.get("_vault") and value.get("id"):
                return value
            extracted = _maybe_offload_dict(db, value, owner_table, owner_id, created_by, module)
            if extracted is not None:
                return extracted
            return {k: walk(v, str(k)) for k, v in value.items()}
        if isinstance(value, list):
            return [walk(v, hint_name) for v in value]
        return value

    try:
        return walk(dict(payload))
    except Exception as exc:  # noqa: BLE001
        print(f"[file-vault] offload skipped: {exc}")
        return payload


def _maybe_offload_string(
    db: Session,
    value: str,
    hint_name: str,
    owner_table: str,
    owner_id: str,
    created_by: Optional[str],
    module: Optional[str],
) -> Any:
    if not value.startswith("data:") or len(value) < MIN_OFFLOAD_BYTES:
        return value
    m = DATA_URI_RE.match(value)
    if not m:
        return value
    mime = (m.group(1) or "").split(";")[0].strip()
    if is_json_file(mime, hint_name):
        return value
    try:
        data = decode_base64(value)
    except Exception:  # noqa: BLE001
        return value
    if len(data) < MIN_OFFLOAD_BYTES:
        return value
    ext = _ext_for(mime, hint_name)
    name = hint_name if Path(hint_name).suffix else f"{hint_name or 'file'}{ext}"
    kind = branding_kind(hint_name, owner_table, name)
    bid = branding_id_for(kind, owner_table, str(owner_id or "")) if kind else None
    row = save_bytes(
        db,
        data,
        source=BRANDING_SOURCE if kind else "crm_json",
        mime_type=mime,
        filename=name,
        owner_table=owner_table,
        owner_id=owner_id,
        module=module,
        created_by=created_by,
        permanent=bool(kind),
        branding_id=bid,
    )
    # Keep a plain URL string so existing <img src={field}> still works.
    if kind:
        return branding_public_url(kind, owner_id)
    return public_url(row.token)


def _maybe_offload_dict(
    db: Session,
    value: dict[str, Any],
    owner_table: str,
    owner_id: str,
    created_by: Optional[str],
    module: Optional[str],
) -> Optional[dict[str, Any]]:
    name = str(value.get("fileName") or value.get("filename") or value.get("name") or "file")
    mime = str(value.get("mimeType") or value.get("mime") or value.get("type") or value.get("fileType") or "")
    raw = value.get("base64") or value.get("dataBuffer") or value.get("data")
    if not isinstance(raw, str) or len(raw) < 80:
        return None
    if is_json_file(mime, name):
        return None
    if not (raw.startswith("data:") or re.fullmatch(r"[A-Za-z0-9+/=\s]+", raw[:80] or "")):
        return None
    try:
        data = decode_base64(raw)
    except Exception:  # noqa: BLE001
        return None
    if len(data) < MIN_OFFLOAD_BYTES:
        return None
    kind = branding_kind(name, owner_table, name)
    bid = branding_id_for(kind, owner_table, str(owner_id or "")) if kind else None
    row = save_bytes(
        db,
        data,
        source=BRANDING_SOURCE if kind else "crm_upload",
        mime_type=mime or None,
        filename=name,
        owner_table=owner_table,
        owner_id=owner_id,
        module=module,
        created_by=created_by,
        permanent=bool(kind),
        branding_id=bid,
    )
    ref = file_ref(row)
    extra = {k: v for k, v in value.items() if k not in {"base64", "dataBuffer", "data", "buffer"}}
    extra.update(ref)
    if kind:
        extra["url"] = branding_public_url(kind, owner_id)
        extra["permanent"] = True
        extra["expiresAt"] = None
    return extra


def stats(db: Session) -> dict[str, Any]:
    ensure_schema(db)
    now = _utcnow()
    active = db.query(FileVault).filter(FileVault.deleted_at.is_(None), FileVault.expires_at > now).count()
    expired = db.query(FileVault).filter(FileVault.deleted_at.is_(None), FileVault.expires_at <= now).count()
    bytes_used = 0
    try:
        for root, _, files in os.walk(vault_dir()):
            for name in files:
                try:
                    bytes_used += (Path(root) / name).stat().st_size
                except OSError:
                    pass
    except OSError:
        pass
    return {
        "ttl_days": TTL_DAYS,
        "active": int(active),
        "pending_delete": int(expired),
        "disk_bytes": bytes_used,
        "root": str(vault_dir()),
    }
