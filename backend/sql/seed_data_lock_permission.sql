-- Grant Data Lock capability to Super Admin + Admin roles (idempotent).
-- resource=dataLock, action=lockUnlock  →  permission code DATA_LOCK_LOCKUNLOCK

INSERT INTO crm_permissions (
  id, status, roleId, resource, module, action, page_tab, granted,
  created_at, updated_at, deleted_at
)
SELECT
  UUID(),
  'active',
  r.id,
  'dataLock',
  'dataLock',
  'lockUnlock',
  'lockUnlock',
  1,
  UTC_TIMESTAMP(),
  UTC_TIMESTAMP(),
  NULL
FROM crm_roles r
WHERE r.deleted_at IS NULL
  AND LOWER(TRIM(r.name)) IN ('super admin', 'admin', 'director')
  AND NOT EXISTS (
    SELECT 1
    FROM crm_permissions p
    WHERE p.deleted_at IS NULL
      AND p.roleId = r.id
      AND p.resource = 'dataLock'
      AND p.action = 'lockUnlock'
  );
