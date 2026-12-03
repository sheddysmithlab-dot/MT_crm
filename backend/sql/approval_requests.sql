-- ================================================================
--  Approvals mailbox — crm_approval_requests
--  Requests from any branch / role → Master Admin inbox
-- ================================================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `crm_approval_requests` (
  `id` VARCHAR(36) NOT NULL,
  `status` VARCHAR(64) NULL DEFAULT 'pending',
  `request_type` VARCHAR(64) NULL,
  `subject` VARCHAR(255) NULL,
  `message` TEXT NULL,
  `amount` DECIMAL(15,2) NULL,
  `priority` VARCHAR(32) NULL DEFAULT 'normal',
  `requester_id` VARCHAR(36) NULL,
  `requester_name` VARCHAR(255) NULL,
  `requester_email` VARCHAR(255) NULL,
  `requester_role` VARCHAR(128) NULL,
  `branch_id` VARCHAR(36) NULL,
  `branch_name` VARCHAR(255) NULL,
  `vehicle_no` VARCHAR(64) NULL,
  `party_name` VARCHAR(255) NULL,
  `reference_type` VARCHAR(64) NULL,
  `reference_id` VARCHAR(64) NULL,
  `recipient_ids` JSON NULL,
  `recipient_names` JSON NULL,
  `to_branch_ids` JSON NULL,
  `read_by_ids` JSON NULL,
  `admin_note` TEXT NULL,
  `reviewed_by_id` VARCHAR(36) NULL,
  `reviewed_by_name` VARCHAR(255) NULL,
  `reviewed_at` DATETIME NULL,
  `read_by_admin` TINYINT(1) NULL DEFAULT 0,
  `notify_requester` TINYINT(1) NULL DEFAULT 0,
  `data_json` JSON NULL,
  `created_at` DATETIME NULL,
  `updated_at` DATETIME NULL,
  `deleted_at` DATETIME NULL,
  `synced_from` VARCHAR(50) NULL DEFAULT 'server',
  PRIMARY KEY (`id`),
  KEY `idx_apr_status` (`status`),
  KEY `idx_apr_requester` (`requester_id`),
  KEY `idx_apr_branch` (`branch_id`),
  KEY `idx_apr_type` (`request_type`),
  KEY `idx_apr_created` (`created_at`),
  KEY `idx_apr_deleted` (`deleted_at`),
  KEY `idx_apr_status_created` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
