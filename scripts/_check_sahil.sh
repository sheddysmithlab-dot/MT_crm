#!/bin/bash
set -euo pipefail
PASS="${MYSQL_ROOT_PASSWORD:-mtcrm_root_change_me}"
docker exec mt_crm_mysql mysql -uroot -p"$PASS" malwa_crm -e "
SELECT id, email, username, name, role, status,
       LEFT(password, 30) AS pwd_prefix,
       CHAR_LENGTH(password) AS pwd_len,
       deleted_at, last_login
FROM crm_users
WHERE LOWER(email) LIKE '%sahil%'
   OR LOWER(username) LIKE '%sahil%'
   OR LOWER(IFNULL(name,'')) LIKE '%sahil%';
SELECT COUNT(*) AS total_users FROM crm_users;
SELECT id, email, role, status FROM crm_users ORDER BY email LIMIT 40;
"
echo "=== recent login 401s ==="
docker logs mt_crm_api --tail 200 2>&1 | grep -iE 'login|401|/api/auth|sahil' | tail -40
