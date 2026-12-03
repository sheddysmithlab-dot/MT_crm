"""Typed models for job-flow / ledger stores (UI list columns).

Previously these were flexible data_json-only tables — UI showed blank columns.
"""
from datetime import datetime
from typing import Any, Optional

from sqlalchemy import String, Text, DateTime, Numeric, Integer, JSON, Float
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base
from app.db.models import TimestampMixin


def _utcnow() -> datetime:
    return datetime.utcnow()


class Inspection(Base, TimestampMixin):
    __tablename__ = "crm_inspections"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vehicleNo: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    partyName: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    vehicle_model: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    vehicleModel: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    vehicle_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    km_reading: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    items: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    job_uid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Estimate(Base, TimestampMixin):
    __tablename__ = "crm_estimates"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    estimate_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vehicleNo: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    partyName: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    total_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    grand_total: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    advance: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    items: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    job_uid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Jobsheet(Base, TimestampMixin):
    __tablename__ = "crm_jobsheets"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    job_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vehicleNo: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    partyName: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    total_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    items: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    inspection_items: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    extra_work: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    subtotal_inspection: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    subtotal_extra: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    discount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    total: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    grand_total: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    contact_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    wheeler: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    assignedManagerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    assignedManagerName: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    assignedManagerPhone: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    job_uid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Invoice(Base, TimestampMixin):
    __tablename__ = "crm_invoices"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    invoice_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vehicleNo: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    partyName: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    total_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    grand_total: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    paid_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    balance: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    items: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    job_uid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Challan(Base, TimestampMixin):
    __tablename__ = "crm_challan"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    challan_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vehicleNo: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    partyName: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    total_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    items: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class SellChallan(Base, TimestampMixin):
    # Live data is in crm_sell_challans (308+ rows). crm_sellchallan is an empty twin.
    __tablename__ = "crm_sell_challans"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    challan_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    estimate_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    parking_status: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    parking_hidden: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    parking_hidden_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    delivery_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vehicleNo: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    partyName: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    total: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    total_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    final_settled_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    payment_received: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    due_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    balance_due: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    contact_no: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    items: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    job_uid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class CashReceipt(Base, TimestampMixin):
    __tablename__ = "crm_cash_receipts"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    receipt_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    payment_mode: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class CustomerLedgerEntry(Base, TimestampMixin):
    __tablename__ = "crm_customer_ledger_entries"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(191), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    entry_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    particular: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    particulars: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    debit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    debit_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    balance: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    reference_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    reference_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    job_uid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class DailyTask(Base, TimestampMixin):
    __tablename__ = "crm_daily_tasks"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    title: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    assigned_to: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    priority: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class MaterialPlan(Base, TimestampMixin):
    """Job Sheet Material Planning — isolated editable checklist (does not mutate jobsheet lines)."""

    __tablename__ = "crm_material_plans"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    plan_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    jobsheet_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    plan_lines: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class ApprovalRequest(Base, TimestampMixin):
    """Personal mailbox — routed by recipient_ids / to_branch_ids."""

    __tablename__ = "crm_approval_requests"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    request_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    subject: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    priority: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    requester_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    requester_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    requester_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    requester_role: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    branch_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    branch_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    reference_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    reference_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    recipient_ids: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    recipient_names: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    to_branch_ids: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    read_by_ids: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    admin_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewed_by_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    reviewed_by_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    read_by_admin: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, default=0)
    notify_requester: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, default=0)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


__all__ = [
    "Inspection",
    "Estimate",
    "Jobsheet",
    "Invoice",
    "Challan",
    "SellChallan",
    "CashReceipt",
    "CustomerLedgerEntry",
    "DailyTask",
    "MaterialPlan",
    "ApprovalRequest",
]
