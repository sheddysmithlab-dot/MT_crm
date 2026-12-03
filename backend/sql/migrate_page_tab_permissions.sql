-- Malwa CRM — page-tab permissions (Manage Roles UI)
-- Replaces VIEW/CREATE/EDIT/DELETE matrix with module page/tab grants.
-- Safe to run multiple times on Hostinger MySQL.
--
-- Storage model (crm_permissions):
--   resource / module = module id (customer, jobs, accounts, …)
--   action            = page tab id (addCustomer, leadsTab, inspectionStep, …)
--   page_tab          = same as action (explicit column for UI/reporting)
-- Legacy rows with action IN (VIEW,CREATE,EDIT,DELETE) still mean "full module".

-- Widen action for long tab keys
ALTER TABLE crm_permissions
  MODIFY COLUMN action VARCHAR(100) NULL;

-- Explicit page-tab column (optional mirror of action)
SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'crm_permissions'
    AND COLUMN_NAME = 'page_tab'
);
SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE crm_permissions ADD COLUMN page_tab VARCHAR(100) NULL AFTER action',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Helpful lookup index
SET @idx_exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'crm_permissions'
    AND INDEX_NAME = 'idx_role_resource_action'
);
SET @sql2 := IF(
  @idx_exists = 0,
  'ALTER TABLE crm_permissions ADD INDEX idx_role_resource_action (roleId, resource, action)',
  'SELECT 1'
);
PREPARE stmt2 FROM @sql2;
EXECUTE stmt2;
DEALLOCATE PREPARE stmt2;

-- Ensure module column exists (some installs only had resource)
SET @mod_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'crm_permissions'
    AND COLUMN_NAME = 'module'
);
SET @sql3 := IF(
  @mod_exists = 0,
  'ALTER TABLE crm_permissions ADD COLUMN module VARCHAR(100) NULL AFTER resource',
  'SELECT 1'
);
PREPARE stmt3 FROM @sql3;
EXECUTE stmt3;
DEALLOCATE PREPARE stmt3;

-- Backfill page_tab from action where missing (non-CRUD = already a tab key)
UPDATE crm_permissions
SET page_tab = action
WHERE (page_tab IS NULL OR page_tab = '')
  AND action IS NOT NULL
  AND UPPER(action) NOT IN ('VIEW', 'CREATE', 'EDIT', 'DELETE');

-- Free soft-deleted role names that block UNIQUE(name) on duplicate
UPDATE crm_roles
SET name = CONCAT(name, '__deleted__', LEFT(id, 8))
WHERE deleted_at IS NOT NULL
  AND name NOT LIKE '%__deleted__%';
