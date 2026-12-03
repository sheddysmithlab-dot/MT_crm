"""SEPARATE typed models for module list/form tables that were flexible-only.

Previously only: id, status, data_json → UI list columns blank in MySQL.
Full payload still stored in data_json; typed cols = searchable/list fields.

Run: python -m scripts.migrate_missing_module_lists
Or:   python -m scripts.migrate_add_columns  (after registry import)
SQL:  sql/ALTER_missing_module_list_columns.sql
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from sqlalchemy import String, Text, DateTime, Numeric, Integer, JSON, Float
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base
from app.db.models import TimestampMixin


# ─── Customer module extras ───────────────────────────────────────────────────

class CustomerJob(Base, TimestampMixin):
    __tablename__ = "crm_customer_jobs"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    job_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    vehicleNo: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class InvoiceItem(Base, TimestampMixin):
    __tablename__ = "crm_invoice_items"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    invoice_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    invoiceId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    productId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    quantity: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Receipt(Base, TimestampMixin):
    __tablename__ = "crm_receipts"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    receipt_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    payment_mode: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Document(Base, TimestampMixin):
    __tablename__ = "crm_documents"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    entity_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    entityType: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    entity_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    entityId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    file_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    fileType: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    file_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


# ─── Jobs module line items ───────────────────────────────────────────────────

class EstimateItem(Base, TimestampMixin):
    __tablename__ = "crm_estimate_items"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    estimate_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    estimateId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    productId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    quantity: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class JobsheetItem(Base, TimestampMixin):
    __tablename__ = "crm_jobsheet_items"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    jobsheet_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    jobsheetId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    productId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    quantity: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    is_issued: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    isIssued: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class ChallanItem(Base, TimestampMixin):
    __tablename__ = "crm_challan_items"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    challan_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    challanId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    productId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    quantity: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class StockTransaction(Base, TimestampMixin):
    __tablename__ = "crm_stock_transactions"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    productId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    reference_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    referenceType: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    reference_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    referenceId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    quantity: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


# ─── Vendors ──────────────────────────────────────────────────────────────────

class VendorLedgerEntry(Base, TimestampMixin):
    __tablename__ = "crm_vendor_ledger_entries"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(191), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vendor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    vendorId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    entry_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    vehicleNo: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    owner_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    work: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    particulars: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    category: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    ref_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    reference_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    reference_id: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    reference_no: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    entry_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True, index=True)
    debit_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    debit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    balance: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    payment_mode: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    wheeler: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    synced_from: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    job_uid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class VendorService(Base, TimestampMixin):
    __tablename__ = "crm_vendor_services"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    vendor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    vendorId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    service_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class ServiceOrder(Base, TimestampMixin):
    __tablename__ = "crm_service_orders"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vendor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    vendorId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    job_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    jobId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class VendorOrder(Base, TimestampMixin):
    __tablename__ = "crm_vendor_orders"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vendor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    vendorId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    job_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    jobId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class VendorInvoice(Base, TimestampMixin):
    __tablename__ = "crm_vendor_invoices"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    invoice_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    vendor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    vendorId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    job_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    jobId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    total_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class VendorInvoiceItem(Base, TimestampMixin):
    __tablename__ = "crm_vendor_invoice_items"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    vendor_invoice_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    vendorInvoiceId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    productId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    quantity: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


# ─── Labour ───────────────────────────────────────────────────────────────────

class LabourLedgerEntry(Base, TimestampMixin):
    __tablename__ = "crm_labour_ledger_entries"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(191), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    labour_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    labourId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    entry_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    entry_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    particulars: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    vehicle_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    vehicleNo: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    owner_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    work: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    wheeler: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    category: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    skill_type: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    reference_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    reference_id: Mapped[Optional[str]] = mapped_column(String(191), nullable=True)
    reference_no: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    debit_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    debit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    payment_mode: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    job_uid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class LabourAttendance(Base, TimestampMixin):
    __tablename__ = "crm_labour_attendance"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    labour_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    labourId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    attendance_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    hours_worked: Mapped[Optional[float]] = mapped_column(Numeric(10, 2), nullable=True)
    overtime_hours: Mapped[Optional[float]] = mapped_column(Numeric(10, 2), nullable=True)
    payment_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class WeeklyBalance(Base, TimestampMixin):
    __tablename__ = "crm_weekly_balances"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    labour_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    labourId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    week_start: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    week_end: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    opening_balance: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    closing_balance: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    total_debit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    total_credit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


# ─── Supplier ─────────────────────────────────────────────────────────────────

class SupplierLedgerEntry(Base, TimestampMixin):
    __tablename__ = "crm_supplier_ledger_entries"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    supplier_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    supplierId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    entry_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    entry_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    particulars: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    category: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    debit_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    debit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    reference_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    reference_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    job_uid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class SupplierProduct(Base, TimestampMixin):
    __tablename__ = "crm_supplier_products"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    supplier_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    supplierId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    product_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    unit: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


# ─── Accounts ─────────────────────────────────────────────────────────────────

class Account(Base, TimestampMixin):
    __tablename__ = "crm_accounts"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    code: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    parent_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    parentId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class GstLedger(Base, TimestampMixin):
    # Live GST rows are in crm_gst_ledger. crm_gstledger is an empty twin.
    __tablename__ = "crm_gst_ledger"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    invoice_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    invoiceId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    gst_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    taxable_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    cgst: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    sgst: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    igst: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    party_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class PurchaseChallan(Base, TimestampMixin):
    __tablename__ = "crm_purchase_challans"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    challan_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    purchase_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    purchaseId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    supplier_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    supplierId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    supplier_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    total_amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class PurchaseChallanItem(Base, TimestampMixin):
    __tablename__ = "crm_purchase_challan_items"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    challan_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    quantity: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class SellChallanItem(Base, TimestampMixin):
    __tablename__ = "crm_sell_challan_items"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    challan_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    quantity: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class PurchaseItem(Base, TimestampMixin):
    __tablename__ = "crm_purchase_items"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    purchase_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    purchaseId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    productId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    quantity: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class JournalEntry(Base, TimestampMixin):
    __tablename__ = "crm_journal_entries"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    source_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    sourceType: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    source_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    sourceId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    narration: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class JournalLine(Base, TimestampMixin):
    __tablename__ = "crm_journal_lines"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    journal_entry_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    journalEntryId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    account_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    accountId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    debit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    credit: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class GstAccount(Base, TimestampMixin):
    __tablename__ = "crm_gst_accounts"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    account_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    tax_rate: Mapped[Optional[float]] = mapped_column(Numeric(8, 2), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class LedgerView(Base, TimestampMixin):
    __tablename__ = "crm_ledger_views"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    account_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    view_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Payment(Base, TimestampMixin):
    __tablename__ = "crm_payments"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    amount: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    invoice_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    invoiceId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    customerId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    vendor_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    vendorId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    payee_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    payeeId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    payee_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    payeeType: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    payment_mode: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


# ─── Settings ─────────────────────────────────────────────────────────────────

class Branch(Base, TimestampMixin):
    __tablename__ = "crm_branches"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    code: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Role(Base, TimestampMixin):
    __tablename__ = "crm_roles"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    name: Mapped[Optional[str]] = mapped_column(String(128), nullable=True, index=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Permission(Base, TimestampMixin):
    __tablename__ = "crm_permissions"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    role_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    roleId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    resource: Mapped[Optional[str]] = mapped_column(String(128), nullable=True, index=True)
    module: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    action: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    # page_tab mirrors action for UI page-tab permissions (e.g. leadsTab, addCustomer)
    page_tab: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    granted: Mapped[Optional[int]] = mapped_column(nullable=True, default=1)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Template(Base, TimestampMixin):
    __tablename__ = "crm_templates"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    body: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class Tax(Base, TimestampMixin):
    __tablename__ = "crm_taxes"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    code: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(8, 2), nullable=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class HsnCode(Base, TimestampMixin):
    __tablename__ = "crm_hsn_codes"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    hsn: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    tax_rate: Mapped[Optional[float]] = mapped_column(Numeric(8, 2), nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class RateHistory(Base, TimestampMixin):
    __tablename__ = "crm_rate_history"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    product_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    rate: Mapped[Optional[float]] = mapped_column(Numeric(15, 2), nullable=True)
    effective_date: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class RateListMemory(Base, TimestampMixin):
    __tablename__ = "crm_rate_list_memory"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    list_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    items: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class AuditLog(Base, TimestampMixin):
    __tablename__ = "crm_audit_logs"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    user_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    userId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    userName: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    branchId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    branchName: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    action: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    action_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    actionType: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    entity_type: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    entityType: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    entity_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    entityId: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    details: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    # Note: SQL also has a `metadata` JSON column — reserved name on Base, so full
    # payload (incl. metadata) is kept in data_json / details.
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    timestamp: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    createdAt: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)


class AccountPeriodLock(Base, TimestampMixin):
    """Per-party calendar-month freeze (vendor / labour / customer / supplier)."""

    __tablename__ = "crm_account_period_locks"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(191), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    party_type: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, index=True)
    party_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    period: Mapped[Optional[str]] = mapped_column(String(7), nullable=True, index=True)
    locked: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    locked_by: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    locked_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


class AppSetting(Base, TimestampMixin):
    __tablename__ = "crm_settings"
    __table_args__ = {"extend_existing": True}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    key: Mapped[Optional[str]] = mapped_column(String(128), nullable=True, index=True)
    category: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    value: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    data_json: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)


# Store name → model (for registry wiring)
MODULE_LIST_MODELS: dict[str, type] = {
    "customer_jobs": CustomerJob,
    "invoice_items": InvoiceItem,
    "receipts": Receipt,
    "documents": Document,
    "estimate_items": EstimateItem,
    "jobsheet_items": JobsheetItem,
    "challan_items": ChallanItem,
    "stock_transactions": StockTransaction,
    "vendor_ledger_entries": VendorLedgerEntry,
    "vendor_services": VendorService,
    "service_orders": ServiceOrder,
    "vendor_orders": VendorOrder,
    "vendor_invoices": VendorInvoice,
    "vendor_invoice_items": VendorInvoiceItem,
    "labour_ledger_entries": LabourLedgerEntry,
    "labour_attendance": LabourAttendance,
    "weekly_balances": WeeklyBalance,
    "supplier_ledger_entries": SupplierLedgerEntry,
    "supplier_products": SupplierProduct,
    "accounts": Account,
    "gstledger": GstLedger,
    "gst_ledger": GstLedger,
    "purchase_challans": PurchaseChallan,
    "purchase_challan_items": PurchaseChallanItem,
    "sell_challan_items": SellChallanItem,
    "purchase_items": PurchaseItem,
    "journal_entries": JournalEntry,
    "journal_lines": JournalLine,
    "gst_accounts": GstAccount,
    "ledger_views": LedgerView,
    "payments": Payment,
    "branches": Branch,
    "roles": Role,
    "permissions": Permission,
    "templates": Template,
    "taxes": Tax,
    "hsn_codes": HsnCode,
    "rate_history": RateHistory,
    "rate_list_memory": RateListMemory,
    "audit_logs": AuditLog,
    "settings": AppSetting,
    "account_period_locks": AccountPeriodLock,
}

__all__ = [
    "MODULE_LIST_MODELS",
    "CustomerJob",
    "InvoiceItem",
    "Receipt",
    "Document",
    "EstimateItem",
    "JobsheetItem",
    "ChallanItem",
    "StockTransaction",
    "VendorLedgerEntry",
    "VendorService",
    "ServiceOrder",
    "VendorOrder",
    "VendorInvoice",
    "VendorInvoiceItem",
    "LabourLedgerEntry",
    "LabourAttendance",
    "WeeklyBalance",
    "SupplierLedgerEntry",
    "SupplierProduct",
    "Account",
    "GstLedger",
    "PurchaseChallan",
    "PurchaseChallanItem",
    "SellChallanItem",
    "PurchaseItem",
    "JournalEntry",
    "JournalLine",
    "GstAccount",
    "LedgerView",
    "Payment",
    "Branch",
    "Role",
    "Permission",
    "Template",
    "Tax",
    "HsnCode",
    "RateHistory",
    "RateListMemory",
    "AuditLog",
    "AppSetting",
    "AccountPeriodLock",
]
