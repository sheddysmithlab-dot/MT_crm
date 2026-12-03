#!/bin/bash
set -euo pipefail
docker cp /tmp/_clear_sahil_cache.py mt_crm_api:/tmp/_clear_sahil_cache.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_clear_sahil_cache.py
docker exec mt_crm_mysql mysql -uroot -pmtcrm_root_change_me malwa_crm <<'SQL'
SELECT id, name, role, roleId FROM crm_profiles WHERE id='8b67a706-40d6-4906-9485-e0474788bdf0';
SELECT id, name, deleted_at, status FROM crm_roles WHERE id IN ('manager','role_1784815151373') OR name LIKE '%Manager%';
SELECT COUNT(*) AS manager_perms FROM crm_permissions WHERE roleId='manager' AND deleted_at IS NULL;
SELECT resource, action FROM crm_permissions WHERE roleId='manager' AND deleted_at IS NULL AND resource='dataLock';
SQL
