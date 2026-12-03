#!/bin/bash
PASS='mtcrm_pass_change_me'
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -N -e "
SELECT TABLE_NAME, COUNT(*) AS cols
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='malwa_crm'
  AND TABLE_NAME IN (
    'crm_customers','crm_jobs','crm_vendors','crm_labour','crm_suppliers',
    'crm_inventory_items','crm_purchases','crm_products','crm_estimates',
    'crm_invoices','crm_cash_receipts','crm_challan','crm_daily_tasks'
  )
GROUP BY TABLE_NAME
ORDER BY TABLE_NAME;
"
echo "==== customers ===="
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -e "SHOW COLUMNS FROM crm_customers;"
echo "==== jobs ===="
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -e "SHOW COLUMNS FROM crm_jobs;"
