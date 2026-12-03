#!/bin/bash
set -euo pipefail
docker cp /tmp/_verify_account_period_lock.py mt_crm_api:/tmp/_verify_account_period_lock.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_verify_account_period_lock.py
docker exec mt_crm_mysql mysql -uroot -pmtcrm_root_change_me malwa_crm -e "SHOW TABLES LIKE 'crm_account_period_locks';"
curl -fsS http://127.0.0.1:8015/api/health/live
echo
