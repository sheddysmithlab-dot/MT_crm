"""WhatsApp Web capture + AI inbox tables.

Table names deliberately avoid the ``crm_`` prefix so schema_bind does not
reflect them into the generic /resources API; they are only reachable through
whatsapp_capture / whatsapp_inbox routes.
"""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Index,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.utcnow()


class WaCaptureToken(Base):
    __tablename__ = "wa_capture_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(191), nullable=False, index=True)
    user_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    token_hint: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class WaCapture(Base):
    __tablename__ = "wa_captures"
    __table_args__ = (
        Index("ix_wa_captures_status_captured", "status", "captured_at"),
        Index("ix_wa_captures_content_created", "content_key", "created_at"),
        Index("ix_wa_captures_module_status", "target_module", "status", "captured_at"),
        Index("ix_wa_captures_vehicle_norm", "vehicle_no_norm"),
        Index("ix_wa_captures_analysis", "analysis_status", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    idempotency_key: Mapped[str] = mapped_column(String(191), nullable=False, unique=True)
    content_key: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    token_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    user_id: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    sender_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    sender_phone: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    chat_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    chat_type: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    chat_name: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    target_module: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    suggested_page: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    message_text: Mapped[str] = mapped_column(Text, nullable=False)
    media_type: Mapped[Optional[str]] = mapped_column(String(16), nullable=True, default="text")
    ocr_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    transcript_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    analysis_status: Mapped[Optional[str]] = mapped_column(String(16), nullable=True, default="none")
    analysis_error: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    analyzed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    ai_doc_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    ai_confidence: Mapped[Optional[Decimal]] = mapped_column(Numeric(5, 4), nullable=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    vehicle_no_norm: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    extracted_json: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    review_json: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    submit_mode: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    submitted_module: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    submitted_page: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    module_record_id: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    addon_record_ids: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    captured_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    source: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    quality: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    is_saved_contact: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    manual: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    classification: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    category: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    category_id: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    vehicle_brand: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    vehicle_model: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    body_size: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    quantity: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    existing_customer_id: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    existing_customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    existing_customer_type: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    lead_id: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    reviewed_by: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    extension_version: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow, nullable=False)


class WaAiSettings(Base):
    __tablename__ = "wa_ai_settings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    provider: Mapped[str] = mapped_column(String(32), default="zai", nullable=False)
    model: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    vision_model: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    stt_model: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    base_url: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    api_key_cipher: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    api_key_hint: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    vision_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    stt_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    max_tokens: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, default=4096)
    temperature: Mapped[Optional[Decimal]] = mapped_column(Numeric(3, 2), nullable=True)
    updated_by: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow, nullable=False)


class WaGroupModuleMap(Base):
    __tablename__ = "wa_group_module_map"
    __table_args__ = (Index("ix_wa_group_module", "target_module", "is_active"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    group_name: Mapped[str] = mapped_column(String(191), nullable=False)
    group_name_norm: Mapped[str] = mapped_column(String(191), nullable=False, unique=True)
    target_module: Mapped[str] = mapped_column(String(32), nullable=False)
    default_page: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    whatsapp_chat_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow, nullable=False)


class WaCaptureMedia(Base):
    __tablename__ = "wa_capture_media"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    capture_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    media_kind: Mapped[str] = mapped_column(String(16), nullable=False)
    mime_type: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    file_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    storage_path: Mapped[str] = mapped_column(String(512), nullable=False)
    vault_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    file_size: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    width: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    height: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    duration_ms: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)


class WaCaptureItem(Base):
    __tablename__ = "wa_capture_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    capture_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    work_name: Mapped[str] = mapped_column(String(512), nullable=False)
    category: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    qty: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("1"), nullable=False)
    unit: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, default="pcs")
    rate: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    source: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, default="manual")
    rate_memory_id: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow, nullable=False)


class WaCaptureSubmission(Base):
    __tablename__ = "wa_capture_submissions"
    __table_args__ = (
        Index("ix_wa_sub_module", "target_module", "target_page", "submitted_at"),
        Index("ix_wa_sub_vehicle", "vehicle_no_norm"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    capture_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    mode: Mapped[str] = mapped_column(String(16), nullable=False)
    target_module: Mapped[str] = mapped_column(String(32), nullable=False)
    target_page: Mapped[str] = mapped_column(String(64), nullable=False)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    vehicle_no_norm: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    payload_json: Mapped[Any] = mapped_column(JSON, nullable=False)
    result_record_ids: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="queued", nullable=False)
    error_message: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    submitted_by: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    submitted_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    applied_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class WaAnalysisJob(Base):
    __tablename__ = "wa_analysis_jobs"
    __table_args__ = (Index("ix_wa_aj_status", "status", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    capture_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    job_type: Mapped[str] = mapped_column(String(32), default="full", nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="queued", nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    locked_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    locked_by: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    last_error: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow, nullable=False)
