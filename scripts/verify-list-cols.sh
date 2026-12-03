#!/bin/bash
sleep 5
docker logs mt_crm_api 2>&1 | grep -E 'ADDED crm_vendor|ADDED crm_labour|ADDED crm_supplier|ADDED crm_accounts|ADDED crm_payments|DONE|migrate error|alive|WROTE' | tail -80
echo "==== health ===="
curl -fsS http://127.0.0.1:8015/api/health/live; echo
echo "==== cols ===="
PASS='mtcrm_pass_change_me'
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -N -e "
SELECT TABLE_NAME, COUNT(*) AS cols
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='malwa_crm'
  AND TABLE_NAME IN (
    'crm_vendor_ledger_entries','crm_labour_ledger_entries',
    'crm_supplier_ledger_entries','crm_labour_attendance',
    'crm_accounts','crm_payments','crm_branches','crm_purchase_challans',
    'crm_customer_ledger_entries'
  )
GROUP BY TABLE_NAME
ORDER BY TABLE_NAME;
"
