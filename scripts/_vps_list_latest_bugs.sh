#!/bin/bash
set -euo pipefail
PASS=$(docker exec mt_crm_mysql printenv MYSQL_ROOT_PASSWORD)
DB=$(docker exec mt_crm_mysql printenv MYSQL_DATABASE)
docker exec mt_crm_mysql mysql -uroot -p"$PASS" "$DB" -e "
SELECT id, status, page_path, LEFT(COALESCE(title, subject, ''), 80) AS title,
       LEFT(COALESCE(description, details, message, ''), 200) AS details,
       created_at
FROM crm_bug_reports
WHERE deleted_at IS NULL OR deleted_at = ''
ORDER BY created_at DESC
LIMIT 8;
SHOW COLUMNS FROM crm_bug_reports;
" 
