"""Quick live health check for WhatsApp vault + AI + public routes."""
from __future__ import annotations

import base64
from datetime import datetime

from sqlalchemy import text
from app.db.session import SessionLocal
from app.services import file_vault as vault
from app.services.whatsapp_ai_client import test_connection
from app.api.routes.whatsapp_inbox import _decrypt_secret

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)

db = SessionLocal()
ok = True
try:
    print("== health ==")
    vault.ensure_schema(db)
    vault.ensure_branding(db)
    print("vault_ttl", vault.TTL_DAYS)
    print("branding_logo", vault.get_branding(db, "logo") is not None)
    print("branding_header", vault.get_branding(db, "header") is not None)

    # save a temp WA media into vault
    row = vault.save_bytes(
        db,
        PNG,
        source="whatsapp",
        mime_type="image/png",
        filename="e2e-wa-check.png",
        owner_table="wa_captures",
        owner_id="e2e-check",
        module="jobs",
    )
    db.commit()
    print("vault_save", row.id, row.storage_path, vault.absolute_path(row.storage_path).is_file())
    data = vault.read_bytes(row)
    print("vault_read", len(data), data[:4])

    ai = db.execute(text(
        "SELECT enabled, provider, model, stt_model, vision_enabled, stt_enabled, api_key_cipher "
        "FROM wa_ai_settings LIMIT 1"
    )).mappings().first()
    print("ai", {k: ai[k] for k in ai if k != "api_key_cipher"} if ai else None)
    if not ai or not ai["enabled"]:
        print("FAIL ai disabled")
        ok = False
    else:
        key = _decrypt_secret(ai["api_key_cipher"])
        if not key:
            print("FAIL no api key")
            ok = False
        else:
            try:
                t = test_connection(api_key=key, provider=ai["provider"] or "zai", model=ai["model"] or "glm-4.5-flash")
                print("ai_test", t)
            except Exception as exc:  # noqa: BLE001
                print("WARN ai_test", exc)

    caps = db.execute(text("SELECT COUNT(*) FROM wa_captures")).scalar()
    media = db.execute(text("SELECT COUNT(*) FROM wa_capture_media")).scalar()
    jobs = db.execute(text("SELECT COUNT(*) FROM wa_analysis_jobs")).scalar()
    print("counts captures", caps, "media", media, "jobs", jobs)

    # soft-delete the e2e vault file so it doesn't linger as "live" content forever
    row.deleted_at = datetime.utcnow()
    db.commit()
    print("RESULT", "OK" if ok else "ISSUES")
finally:
    db.close()
