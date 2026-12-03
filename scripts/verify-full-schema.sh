#!/bin/bash
PASS=mtcrm_pass_change_me
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -N -e "
SELECT TABLE_NAME, COUNT(*) AS cols
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='malwa_crm' AND TABLE_NAME IN (
  'crm_customers','crm_estimates','crm_inspections','crm_invoices',
  'crm_vendor_ledger_entries','crm_labour_attendance','crm_sync_queue','crm_settings'
)
GROUP BY TABLE_NAME ORDER BY TABLE_NAME;
"
curl -fsS http://127.0.0.1:8015/api/health/live; echo
