# Missing module list/form SQL columns (separate pack)

## Problem
Many `crm_*` tables only had: `id`, `status`, `data_json`, timestamps.
UI lists/forms save fields like `party_name`, `entry_date`, `debit_amount` into JSON —
MySQL list columns looked blank.

## Already typed (before this pack)
customers, jobs, vendors, labour, suppliers, inventory_*, purchases, vouchers,
products, users, profiles, inspections, estimates, jobsheets, invoices, challan,
sellchallan, cash_receipts, customer_ledger_entries, daily_tasks

## This pack adds typed list columns for
| Module | Tables |
|--------|--------|
| Customer | customer_jobs, invoice_items, receipts, documents + ledger extras |
| Jobs | estimate_items, jobsheet_items, challan_items, stock_transactions |
| Vendors | vendor_ledger_entries, vendor_services, service_orders, vendor_orders, vendor_invoices, vendor_invoice_items |
| Labour | labour_ledger_entries, labour_attendance, weekly_balances |
| Supplier | supplier_ledger_entries, supplier_products |
| Accounts | accounts, gstledger, purchase_challans(+items), sell_challan_items, purchase_items, journal_*, gst_accounts, ledger_views, payments |
| Settings | branches, roles, permissions, templates, taxes, hsn_codes, rate_*, audit_logs, settings |

## Files (alag)
- `backend/app/db/models_module_lists.py` — SQLAlchemy models
- `backend/scripts/migrate_missing_module_lists.py` — ADD COLUMN migrator
- `backend/sql/ALTER_missing_module_list_columns.sql` — manual SQL sample
- Wired into `registry.py` + `TYPED_STORES` + `migrate_add_columns.py`

## Run on VPS
```bash
docker exec -it mt_crm_api python -m scripts.migrate_missing_module_lists
# or (full all typed models):
docker exec -it mt_crm_api python -m scripts.migrate_add_columns
```

Still flexible (system only — OK as JSON): meta, conflicts, syncQueue, sync_status,
offline_operations, system_logs, backup_history, sequences
