#!/bin/bash
set -euo pipefail
PASS="${MYSQL_ROOT_PASSWORD:-mtcrm_root_change_me}"
echo "=== crm_users ==="
docker exec mt_crm_mysql mysql -uroot -p"$PASS" malwa_crm -N -e "SELECT COUNT(*) FROM crm_users; SELECT id,email,username,name,role,status FROM crm_users;"
echo "=== crm_profiles (sahil-ish) ==="
docker exec mt_crm_mysql mysql -uroot -p"$PASS" malwa_crm -e "SELECT id,user_id,email,username,name,role,status FROM crm_profiles WHERE LOWER(IFNULL(email,'')) LIKE '%sahil%' OR LOWER(IFNULL(username,'')) LIKE '%sahil%' OR LOWER(IFNULL(name,'')) LIKE '%sahil%' LIMIT 20;"
echo "=== all profiles ==="
docker exec mt_crm_mysql mysql -uroot -p"$PASS" malwa_crm -e "SELECT id,user_id,email,username,name,role,status FROM crm_profiles WHERE deleted_at IS NULL ORDER BY email LIMIT 50;"
echo "=== env DATABASE_URL hint ==="
docker exec mt_crm_api printenv DATABASE_URL | sed -E 's#://[^:]+:[^@]+@#://***:***@#'
echo "=== databases ==="
docker exec mt_crm_mysql mysql -uroot -p"$PASS" -e "SHOW DATABASES;"
