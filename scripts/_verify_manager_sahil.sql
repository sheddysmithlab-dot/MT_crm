SELECT id, name, role, roleId FROM crm_profiles WHERE id='8b67a706-40d6-4906-9485-e0474788bdf0';
SELECT id, name, deleted_at, status FROM crm_roles WHERE id IN ('manager','role_1784815151373') OR name LIKE '%Manager%';
SELECT COUNT(*) AS manager_perms FROM crm_permissions WHERE roleId='manager' AND deleted_at IS NULL;
SELECT resource, action FROM crm_permissions WHERE roleId='manager' AND deleted_at IS NULL AND resource='dataLock';
