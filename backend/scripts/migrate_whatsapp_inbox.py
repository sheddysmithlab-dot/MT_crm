"""Apply WhatsApp inbox schema safely (add missing columns / create tables).

Usage (from backend/):
  python scripts/migrate_whatsapp_inbox.py
"""
from __future__ import annotations

import sys
import uuid
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import inspect, text

from app.db.session import engine, SessionLocal
from app.db.models_whatsapp import (
    WaAiSettings,
    WaAnalysisJob,
    WaCapture,
    WaCaptureItem,
    WaCaptureMedia,
    WaCaptureSubmission,
    WaCaptureToken,
    WaGroupModuleMap,
)
from app.db.session import Base


CAPTURE_COLUMNS = [
    ("chat_name", "VARCHAR(191) NULL"),
    ("target_module", "VARCHAR(32) NULL"),
    ("suggested_page", "VARCHAR(64) NULL"),
    ("media_type", "VARCHAR(16) NULL DEFAULT 'text'"),
    ("ocr_text", "MEDIUMTEXT NULL"),
    ("transcript_text", "MEDIUMTEXT NULL"),
    ("analysis_status", "VARCHAR(16) NULL DEFAULT 'none'"),
    ("analysis_error", "VARCHAR(512) NULL"),
    ("analyzed_at", "DATETIME NULL"),
    ("ai_doc_type", "VARCHAR(64) NULL"),
    ("ai_confidence", "DECIMAL(5,4) NULL"),
    ("vehicle_no", "VARCHAR(64) NULL"),
    ("vehicle_no_norm", "VARCHAR(64) NULL"),
    ("extracted_json", "JSON NULL"),
    ("review_json", "JSON NULL"),
    ("submit_mode", "VARCHAR(16) NULL"),
    ("submitted_module", "VARCHAR(32) NULL"),
    ("submitted_page", "VARCHAR(64) NULL"),
    ("module_record_id", "VARCHAR(191) NULL"),
    ("addon_record_ids", "JSON NULL"),
]

CAPTURE_INDEXES = [
    ("ix_wa_captures_module_status", "(target_module, status, captured_at)"),
    ("ix_wa_captures_vehicle_norm", "(vehicle_no_norm)"),
    ("ix_wa_captures_analysis", "(analysis_status, created_at)"),
    ("ix_wa_captures_chat_name", "(chat_name)"),
]

SEED_GROUPS = [
    ("Jobs", "jobs", "jobs", "estimate"),
    ("Accounts", "accounts", "accounts", "purchase"),
    ("Customer", "customer", "customer", "leads"),
    ("Vendors", "vendors", "vendors", "details"),
    ("Supplier", "supplier", "supplier", "details"),
    ("Employee", "employee", "labour", "details"),
    ("Announcements", "announcements", "other", "inbox"),
    ("Inventory", "inventory", "inventory", "stock"),
    ("O&M", "o&m", "om", "overall"),
]


def _existing_columns(table: str) -> set[str]:
    insp = inspect(engine)
    if table not in insp.get_table_names():
        return set()
    return {c["name"] for c in insp.get_columns(table)}


def _existing_indexes(table: str) -> set[str]:
    insp = inspect(engine)
    if table not in insp.get_table_names():
        return set()
    return {ix["name"] for ix in insp.get_indexes(table)}


def main() -> None:
    print("Creating wa_* tables if missing…")
    Base.metadata.create_all(
        bind=engine,
        tables=[
            WaCaptureToken.__table__,
            WaCapture.__table__,
            WaAiSettings.__table__,
            WaGroupModuleMap.__table__,
            WaCaptureMedia.__table__,
            WaCaptureItem.__table__,
            WaCaptureSubmission.__table__,
            WaAnalysisJob.__table__,
        ],
    )

    cols = _existing_columns("wa_captures")
    with engine.begin() as conn:
        for name, ddl in CAPTURE_COLUMNS:
            if name in cols:
                print(f"  skip column wa_captures.{name}")
                continue
            sql = f"ALTER TABLE wa_captures ADD COLUMN {name} {ddl}"
            print(f"  ADD {name}")
            conn.execute(text(sql))

        indexes = _existing_indexes("wa_captures")
        for name, cols_sql in CAPTURE_INDEXES:
            if name in indexes:
                print(f"  skip index {name}")
                continue
            try:
                conn.execute(text(f"CREATE INDEX {name} ON wa_captures {cols_sql}"))
                print(f"  INDEX {name}")
            except Exception as e:  # noqa: BLE001
                print(f"  index {name} warn: {e}")

    db = SessionLocal()
    try:
        now = datetime.utcnow()
        for group_name, norm, module, page in SEED_GROUPS:
            exists = (
                db.query(WaGroupModuleMap.id)
                .filter(WaGroupModuleMap.group_name_norm == norm)
                .first()
            )
            if exists:
                continue
            db.add(
                WaGroupModuleMap(
                    id=str(uuid.uuid4()),
                    group_name=group_name,
                    group_name_norm=norm,
                    target_module=module,
                    default_page=page,
                    is_active=True,
                    created_at=now,
                    updated_at=now,
                )
            )
            print(f"  seed group map: {group_name} -> {module}")
        if not db.query(WaAiSettings.id).first():
            db.add(
                WaAiSettings(
                    id=str(uuid.uuid4()),
                    enabled=False,
                    provider="zai",
                    model="glm-4.5-flash",
                    vision_model="glm-4.6v-flash",
                    stt_model="browser",
                    vision_enabled=True,
                    stt_enabled=True,
                    created_at=now,
                    updated_at=now,
                )
            )
            print("  seed wa_ai_settings singleton (Z.AI free Flash)")
        db.commit()
    finally:
        db.close()

    # Additive columns for existing MySQL installs
    try:
        with engine.begin() as conn:
            for stmt in (
                "ALTER TABLE wa_ai_settings ADD COLUMN vision_model VARCHAR(128) NULL",
                "ALTER TABLE wa_ai_settings ADD COLUMN stt_model VARCHAR(128) NULL",
                "ALTER TABLE wa_ai_settings ADD COLUMN base_url VARCHAR(255) NULL",
            ):
                try:
                    conn.execute(text(stmt))
                    print(f"  {stmt}")
                except Exception as e:  # noqa: BLE001
                    if "Duplicate column" in str(e) or "1060" in str(e):
                        pass
                    else:
                        print(f"  skip alter: {e}")
    except Exception as e:  # noqa: BLE001
        print(f"  alter skip: {e}")

    print("OK: WhatsApp inbox schema ready")


if __name__ == "__main__":
    main()
