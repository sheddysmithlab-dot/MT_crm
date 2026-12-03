#!/usr/bin/env python3
"""Apply additive perf indexes on live Hostinger MySQL (idempotent)."""
from sqlalchemy.engine.url import make_url
from app.core.config import settings
import pymysql

url = make_url(settings.DATABASE_URL)
conn = pymysql.connect(
    host=url.host,
    user=url.username,
    password=url.password,
    database=url.database,
    port=url.port or 3306,
    charset="utf8mb4",
    autocommit=True,
)
cur = conn.cursor()
pairs = [
    ("crm_inspections", "idx_insp_deleted_updated", "deleted_at, updated_at"),
    ("crm_inspections", "idx_insp_status_updated", "status, updated_at"),
    ("crm_estimates", "idx_est_deleted_updated", "deleted_at, updated_at"),
    ("crm_jobsheets", "idx_js_deleted_updated", "deleted_at, updated_at"),
    ("crm_invoices", "idx_inv_deleted_updated", "deleted_at, updated_at"),
    ("crm_challan", "idx_challan_deleted_updated", "deleted_at, updated_at"),
    ("crm_sellchallan", "idx_sellchallan_deleted_updated", "deleted_at, updated_at"),
    ("crm_cash_receipts", "idx_cash_deleted_updated", "deleted_at, updated_at"),
    ("crm_customers", "idx_cust_deleted_updated", "deleted_at, updated_at"),
    ("crm_customer_ledger_entries", "idx_cle_deleted_updated", "deleted_at, updated_at"),
    ("crm_vendor_ledger_entries", "idx_vle_deleted_updated", "deleted_at, updated_at"),
    ("crm_labour_ledger_entries", "idx_lle_deleted_updated", "deleted_at, updated_at"),
    ("crm_supplier_ledger_entries", "idx_sle_deleted_updated", "deleted_at, updated_at"),
    ("crm_users", "idx_users_deleted_status", "deleted_at, status"),
    ("crm_customer_jobs", "idx_cjobs_deleted_updated", "deleted_at, updated_at"),
    ("crm_jobs", "idx_jobs_deleted_updated", "deleted_at, updated_at"),
    ("crm_jobs", "idx_jobs_status_updated", "status, updated_at"),
]
for table, idx, cols in pairs:
    cur.execute(
        "SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=%s AND table_name=%s AND index_name=%s",
        (url.database, table, idx),
    )
    if cur.fetchone()[0]:
        print("exists", table, idx)
        continue
    cur.execute(
        "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=%s AND table_name=%s",
        (url.database, table),
    )
    if not cur.fetchone()[0]:
        print("no table", table)
        continue
    try:
        cur.execute(f"CREATE INDEX `{idx}` ON `{table}` ({cols})")
        print("created", table, idx)
    except Exception as e:  # noqa: BLE001
        print("err", table, idx, e)
cur.close()
conn.close()
print("DONE")
