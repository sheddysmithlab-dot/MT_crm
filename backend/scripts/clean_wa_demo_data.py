"""Wipe WhatsApp capture demo/old data; keep AI settings + group maps + tokens."""
from sqlalchemy import text
from app.db.session import SessionLocal

TABLES = [
    "wa_capture_items",
    "wa_capture_media",
    "wa_capture_submissions",
    "wa_analysis_jobs",
    "wa_captures",
]

db = SessionLocal()
try:
    before = {}
    for t in TABLES:
        try:
            before[t] = db.execute(text(f"SELECT COUNT(*) FROM {t}")).scalar()
        except Exception as exc:  # noqa: BLE001
            before[t] = f"err:{exc}"
    print("BEFORE", before)

    # Disable FK checks for MySQL cleanup order
    db.execute(text("SET FOREIGN_KEY_CHECKS=0"))
    for t in TABLES:
        try:
            db.execute(text(f"DELETE FROM {t}"))
            print("cleared", t)
        except Exception as exc:  # noqa: BLE001
            db.rollback()
            print("skip", t, exc)
            db.execute(text("SET FOREIGN_KEY_CHECKS=0"))
    db.execute(text("SET FOREIGN_KEY_CHECKS=1"))
    db.commit()

    after = {}
    for t in TABLES:
        try:
            after[t] = db.execute(text(f"SELECT COUNT(*) FROM {t}")).scalar()
        except Exception as exc:  # noqa: BLE001
            after[t] = f"err:{exc}"
    print("AFTER", after)

    ai = db.execute(text(
        "SELECT enabled, provider, model, stt_model, vision_enabled, stt_enabled FROM wa_ai_settings LIMIT 1"
    )).mappings().first()
    print("AI_SETTINGS", dict(ai) if ai else None)
    maps = db.execute(text("SELECT COUNT(*) FROM wa_group_module_map")).scalar()
    tokens = db.execute(text("SELECT COUNT(*) FROM wa_capture_tokens WHERE revoked_at IS NULL")).scalar()
    print("group_maps", maps, "active_tokens", tokens)
finally:
    db.close()
