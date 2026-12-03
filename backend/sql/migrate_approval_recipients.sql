-- Personal Approvals routing + bell notifications support
-- Safe to re-run (ADD COLUMN IF NOT EXISTS pattern via procedure-less checks)

SET NAMES utf8mb4;

-- recipient_ids
SET @c := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_approval_requests' AND COLUMN_NAME = 'recipient_ids'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_approval_requests` ADD COLUMN `recipient_ids` JSON NULL AFTER `reference_id`',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_approval_requests' AND COLUMN_NAME = 'recipient_names'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_approval_requests` ADD COLUMN `recipient_names` JSON NULL AFTER `recipient_ids`',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_approval_requests' AND COLUMN_NAME = 'to_branch_ids'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_approval_requests` ADD COLUMN `to_branch_ids` JSON NULL AFTER `recipient_names`',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_approval_requests' AND COLUMN_NAME = 'read_by_ids'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_approval_requests` ADD COLUMN `read_by_ids` JSON NULL AFTER `to_branch_ids`',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_approval_requests' AND COLUMN_NAME = 'notify_requester'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_approval_requests` ADD COLUMN `notify_requester` TINYINT(1) NULL DEFAULT 0 AFTER `read_by_admin`',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- Soft-delete + sync columns (TimestampMixin)
SET @c := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_approval_requests' AND COLUMN_NAME = 'deleted_at'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_approval_requests` ADD COLUMN `deleted_at` DATETIME NULL',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_approval_requests' AND COLUMN_NAME = 'synced_from'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_approval_requests` ADD COLUMN `synced_from` VARCHAR(50) NULL DEFAULT ''server''',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- Bell feed indexes
SET @c := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_approval_requests' AND INDEX_NAME = 'idx_apr_status_created'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_approval_requests` ADD KEY `idx_apr_status_created` (`status`, `created_at`)',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_customers' AND INDEX_NAME = 'idx_cust_type_created'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_customers` ADD KEY `idx_cust_type_created` (`type`, `created_at`)',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
