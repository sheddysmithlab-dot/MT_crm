"""
Resource model registry.

Preferred path (production): after `apply_full_schema.py`, models are
reflected 1:1 from MySQL tables defined in malwa_crm_full_schema.sql.

Fallback: typed models + flexible stubs (dev without MySQL schema apply).
"""
from __future__ import annotations

from sqlalchemy import String, DateTime, JSON
from sqlalchemy.orm import mapped_column

from app.db.session import Base
from app.db.models import TimestampMixin
from app.db.architecture_registry import (
    all_store_names,
    mysql_table_name,
    ONLINE_ONLY_STORES,
    MODULE_STORES,
    STORE_FILE_PATHS,
)
from app.db.models import Customer, User, Profile, ONLINE_ONLY_TABLES as _BASE_ONLINE_ONLY
from app.db.models_extra import (
    Job,
    Vendor,
    Labour,
    Supplier,
    InventoryCategory,
    InventoryItem,
    StockMovement,
    Purchase,
    Voucher,
    Product,
)
from app.db.models_jobflow import (
    Inspection,
    Estimate,
    Jobsheet,
    Invoice,
    Challan,
    SellChallan,
    CashReceipt,
    CustomerLedgerEntry,
    DailyTask,
    MaterialPlan,
    ApprovalRequest,
)
from app.db.models_module_lists import MODULE_LIST_MODELS

# Auth-critical models stay declarative (match full schema columns)
RESOURCE_MODELS: dict[str, type] = {
    "users": User,
    "profiles": Profile,
    "customers": Customer,
    "jobs": Job,
    "vendors": Vendor,
    "labour": Labour,
    "suppliers": Supplier,
    "inventory_categories": InventoryCategory,
    "inventory_items": InventoryItem,
    "stock_movements": StockMovement,
    "purchases": Purchase,
    "vouchers": Voucher,
    "products": Product,
    "inspections": Inspection,
    "estimates": Estimate,
    "jobsheets": Jobsheet,
    "invoices": Invoice,
    "challan": Challan,
    "challans": Challan,  # overwritten by schema bind to crm_challans when present
    "sellchallan": SellChallan,
    "sell_challans": SellChallan,
    "cash_receipts": CashReceipt,
    "customer_ledger_entries": CustomerLedgerEntry,
    "daily_tasks": DailyTask,
    "material_plans": MaterialPlan,
    "approval_requests": ApprovalRequest,
    **MODULE_LIST_MODELS,
}

SEARCH_FIELDS: dict[str, list[str]] = {
    "customers": ["name", "phone", "email", "company"],
    "jobs": ["job_no", "vehicle_no", "customer_name", "party_name", "status"],
    "vendors": ["name", "code", "phone", "company"],
    "labour": ["name", "code", "phone"],
    "suppliers": ["name", "code", "phone", "company"],
    "inventory_categories": ["name"],
    "inventory_items": ["name", "code", "material_name"],
    "stock_movements": ["item_id", "movement_type", "reference_id"],
    "purchases": ["invoice_no", "supplier_name", "status"],
    "vouchers": ["voucher_no", "voucher_type", "payee_name"],
    "products": ["name", "code", "category"],
    "inspections": ["status", "vehicle_no", "party_name", "date"],
    "estimates": ["estimate_no", "status", "vehicle_no", "party_name", "date"],
    "jobsheets": ["job_no", "status", "vehicle_no", "party_name", "date"],
    "material_plans": ["plan_no", "jobsheet_id", "vehicle_no", "party_name", "date"],
    "invoices": ["invoice_no", "status", "vehicle_no", "party_name", "date"],
    "challan": ["challan_no", "status", "vehicle_no", "party_name", "date"],
    "challans": ["challan_no", "status", "vehicle_no", "party_name", "date"],
    "sellchallan": ["challan_no", "status", "vehicle_no", "party_name", "phone", "contact_no", "date", "final_settled_amount", "payment_received", "due_amount", "balance_due", "estimate_date", "assignedManagerName", "assignedManagerId", "assignedManagerPhone"],
    "sell_challans": ["challan_no", "status", "vehicle_no", "party_name", "phone", "contact_no", "date", "final_settled_amount", "payment_received", "due_amount", "balance_due", "estimate_date", "assignedManagerName", "assignedManagerId", "assignedManagerPhone"],
    "cash_receipts": ["receipt_no", "customer_name", "party_name", "vehicle_no", "date"],
    "incentive_report_updates": ["change_type", "vehicle_no", "party_name", "challan_no", "receipt_no", "assignedManagerName"],
    "incentive_report_party_dues": ["party_name", "phone", "assignedManagerName"],
    "customer_ledger_entries": [
        "customer_name",
        "particular",
        "particulars",
        "description",
        "vehicle_no",
        "date",
        "entry_date",
        "type",
        "customer_id",
    ],
    "accounts": ["code", "name", "type"],
    "daily_tasks": ["status", "title", "date"],
    "bug_reports": [
        "status",
        "title",
        "details",
        "page_path",
        "page_title",
        "reporter_name",
        "reporter_email",
        "reporter_role",
    ],
    "approval_requests": [
        "status",
        "subject",
        "request_type",
        "requester_name",
        "requester_role",
        "branch_name",
        "vehicle_no",
        "party_name",
        "priority",
        "recipient_ids",
        "recipient_names",
        "to_branch_ids",
    ],
    "account_period_locks": ["party_type", "party_id", "period", "status"],
    "vendor_ledger_entries": ["vendor_id", "entry_date", "vehicle_no", "work", "particulars"],
    "labour_ledger_entries": ["labour_id", "entry_date", "particulars", "vehicle_no", "work", "owner_name"],
    "labour_attendance": ["labour_id", "date", "attendance_date", "status"],
    "supplier_ledger_entries": ["supplier_id", "entry_date", "particulars"],
    "receipts": ["receipt_no", "customer_name", "date"],
    "payments": ["customer_id", "vendor_id", "date", "amount"],
    "purchase_challans": ["challan_no", "supplier_name", "date", "status"],
    "branches": ["name", "code", "status"],
    "gstledger": ["invoice_id", "gst_type", "date", "party_name"],
    "gst_ledger": ["invoice_id", "gst_type", "date", "party_name"],
    "users": ["email", "username", "name"],
    "profiles": ["email", "name", "username"],
}

# Full schema has SEPARATE tables for these — do NOT merge to one model
ALIAS_MAP: dict[str, str] = {}


def _make_flexible(store: str) -> type:
    table = mysql_table_name(store)
    class_name = "".join(p.title() for p in store.replace("-", "_").split("_")) + "Doc"
    attrs = {
        "__tablename__": table,
        "__table_args__": {"extend_existing": True},
        "id": mapped_column(String(36), primary_key=True),
        "status": mapped_column(String(64), nullable=True, index=True),
        "data_json": mapped_column(JSON, nullable=True),
        "__module__": __name__,
    }
    return type(class_name, (Base, TimestampMixin), attrs)


for _store in all_store_names():
    if _store in RESOURCE_MODELS:
        continue
    RESOURCE_MODELS[_store] = _make_flexible(_store)
    SEARCH_FIELDS.setdefault(_store, ["status"])

for extra in ("job_operations_queue", "user_page_visibility"):
    if extra not in RESOURCE_MODELS:
        RESOURCE_MODELS[extra] = _make_flexible(extra)
        SEARCH_FIELDS.setdefault(extra, ["status"])


def adopt_full_schema_models() -> int:
    """
    Replace RESOURCE_MODELS with reflected classes from live MySQL
    (malwa_crm_full_schema). Keeps users/profiles declarative for auth stability
    unless reflection also provides them (then prefer reflected for column parity).
    """
    from app.db.schema_bind import bind_schema_models

    bound = bind_schema_models(force=True)
    if not bound:
        return 0
    # Prefer reflected models for every store that exists physically
    for store, cls in bound.items():
        RESOURCE_MODELS[store] = cls
    # Auth: if reflected users/profiles exist, use them (same table)
    return len(bound)


SYNCABLE_TABLES = frozenset(RESOURCE_MODELS.keys())
ONLINE_ONLY_TABLES = frozenset(set(_BASE_ONLINE_ONLY) | set(ONLINE_ONLY_STORES))

__all__ = [
    "RESOURCE_MODELS",
    "SEARCH_FIELDS",
    "SYNCABLE_TABLES",
    "ONLINE_ONLY_TABLES",
    "MODULE_STORES",
    "STORE_FILE_PATHS",
    "ALIAS_MAP",
    "adopt_full_schema_models",
]
