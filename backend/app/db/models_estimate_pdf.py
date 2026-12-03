"""Job PDF blobs (estimate / labour_bill / invoice) via public WhatsApp download links."""
from __future__ import annotations

from typing import Optional

from datetime import datetime

from sqlalchemy import DateTime, String, Integer, LargeBinary
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base
from app.db.models import TimestampMixin


class EstimatePdf(Base, TimestampMixin):
    __tablename__ = "crm_estimate_pdfs"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    doc_type: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, default="estimate", index=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    estimate_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    reference_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    mime_type: Mapped[Optional[str]] = mapped_column(String(100), nullable=True, default="application/pdf")
    file_size: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, default=0)
    content: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True)
    vault_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True, index=True)
