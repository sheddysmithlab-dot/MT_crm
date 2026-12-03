-- Support Labour Bill + Invoice PDFs on same table (WhatsApp download links)
SET NAMES utf8mb4;

SET @c := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_estimate_pdfs' AND COLUMN_NAME = 'doc_type'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_estimate_pdfs` ADD COLUMN `doc_type` VARCHAR(32) NULL DEFAULT ''estimate'' AFTER `filename`',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_estimate_pdfs' AND COLUMN_NAME = 'reference_id'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_estimate_pdfs` ADD COLUMN `reference_id` VARCHAR(36) NULL AFTER `estimate_id`',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'crm_estimate_pdfs' AND INDEX_NAME = 'idx_doc_type'
);
SET @sql := IF(@c = 0,
  'ALTER TABLE `crm_estimate_pdfs` ADD KEY `idx_doc_type` (`doc_type`)',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
