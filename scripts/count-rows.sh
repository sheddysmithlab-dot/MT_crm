#!/bin/bash
set -euo pipefail
PASS='mtcrm_pass_change_me'
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -e "
SELECT 'customers' AS t, COUNT(*) AS c FROM crm_customers
UNION ALL SELECT 'jobs', COUNT(*) FROM crm_jobs
UNION ALL SELECT 'estimates', COUNT(*) FROM crm_estimates
UNION ALL SELECT 'inspections', COUNT(*) FROM crm_inspections
UNION ALL SELECT 'invoices', COUNT(*) FROM crm_invoices
UNION ALL SELECT 'users', COUNT(*) FROM crm_users;
"
