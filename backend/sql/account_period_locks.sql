CREATE TABLE IF NOT EXISTS `crm_account_period_locks` (
  `id` VARCHAR(191) NOT NULL,
  `status` VARCHAR(64) NULL,
  `party_type` VARCHAR(32) NULL,
  `party_id` VARCHAR(36) NULL,
  `period` VARCHAR(7) NULL,
  `locked` INT NULL DEFAULT 1,
  `locked_by` VARCHAR(36) NULL,
  `locked_at` DATETIME NULL,
  `notes` TEXT NULL,
  `data_json` JSON NULL,
  `created_at` DATETIME NOT NULL,
  `updated_at` DATETIME NOT NULL,
  `deleted_at` DATETIME NULL,
  `synced_from` VARCHAR(50) NULL,
  PRIMARY KEY (`id`),
  KEY `ix_apl_party_period` (`party_type`, `party_id`, `period`),
  KEY `ix_apl_deleted` (`deleted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
