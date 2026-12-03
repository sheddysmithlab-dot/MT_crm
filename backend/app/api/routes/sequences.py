"""Server-side atomic document counters (replaces per-browser Dexie sequences)."""
from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import User
from app.db.session import get_db, engine

router = APIRouter()

_ENSURED = False


def _ensure_table() -> None:
    global _ENSURED
    if _ENSURED:
        return
    ddl = """
    CREATE TABLE IF NOT EXISTS crm_sequences (
      seq_key VARCHAR(64) NOT NULL PRIMARY KEY,
      value BIGINT NOT NULL DEFAULT 0,
      updated_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    """
    try:
        with engine.begin() as conn:
            conn.execute(text(ddl))
        _ENSURED = True
    except Exception:  # noqa: BLE001
        # Table may already exist or DB briefly unavailable — retry next call
        pass


@router.post("/next")
def next_sequence(
    body: dict,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """
    Atomically increment a named counter.
    body: { "key": "invoice", "prefix": "INV-", "pad": 4 }
    returns: { "key", "value", "code" }
    """
    _ensure_table()
    key = str((body or {}).get("key") or "").strip() or "default"
    prefix = str((body or {}).get("prefix") or "")
    pad = int((body or {}).get("pad") or 0)

    # MySQL upsert + read in one transaction
    db.execute(
        text(
            """
            INSERT INTO crm_sequences (seq_key, value, updated_at)
            VALUES (:k, 1, :now)
            ON DUPLICATE KEY UPDATE
              value = value + 1,
              updated_at = VALUES(updated_at)
            """
        ),
        {"k": key, "now": datetime.utcnow()},
    )
    row = db.execute(
        text("SELECT value FROM crm_sequences WHERE seq_key = :k"),
        {"k": key},
    ).fetchone()
    db.commit()
    value = int(row[0]) if row else 1
    code = f"{prefix}{str(value).zfill(pad)}" if pad > 0 else f"{prefix}{value}"
    return {"success": True, "key": key, "value": value, "code": code, "id": str(uuid.uuid4())}
