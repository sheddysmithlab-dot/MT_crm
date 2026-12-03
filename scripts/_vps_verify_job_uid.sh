#!/bin/bash
set -euo pipefail
echo "=== health ==="
curl -fsS http://127.0.0.1:8015/api/health/live
echo
PASS=$(docker exec mt_crm_mysql printenv MYSQL_ROOT_PASSWORD)
DB=$(docker exec mt_crm_mysql printenv MYSQL_DATABASE)
echo "=== job_uid columns ==="
docker exec mt_crm_mysql mysql -uroot -p"$PASS" "$DB" -N -e \
  "SELECT TABLE_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='$DB' AND COLUMN_NAME='job_uid' ORDER BY TABLE_NAME;"
