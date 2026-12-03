-- Job visit identity (short shared job_uid across inspection → invoice + ledgers)
-- Safe to re-run: checks information_schema before ADD.

SET @db := DATABASE();

-- Helper pattern: ADD COLUMN IF NOT EXISTS via prepared statements

-- crm_inspections
SET @sql := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='crm_inspections' AND COLUMN_NAME='job_uid'),
    'SELECT 1',
    'ALTER TABLE crm_inspections ADD COLUMN job_uid VARCHAR(24) NULL, ADD INDEX idx_inspections_job_uid (job_uid)'
  )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_estimates
SET @sql := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='crm_estimates' AND COLUMN_NAME='job_uid'),
    'SELECT 1',
    'ALTER TABLE crm_estimates ADD COLUMN job_uid VARCHAR(24) NULL, ADD INDEX idx_estimates_job_uid (job_uid)'
  )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_jobsheets
SET @sql := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='crm_jobsheets' AND COLUMN_NAME='job_uid'),
    'SELECT 1',
    'ALTER TABLE crm_jobsheets ADD COLUMN job_uid VARCHAR(24) NULL, ADD INDEX idx_jobsheets_job_uid (job_uid)'
  )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_sell_challans
SET @sql := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='crm_sell_challans' AND COLUMN_NAME='job_uid'),
    'SELECT 1',
    'ALTER TABLE crm_sell_challans ADD COLUMN job_uid VARCHAR(24) NULL, ADD INDEX idx_sell_challans_job_uid (job_uid)'
  )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_invoices
SET @sql := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='crm_invoices' AND COLUMN_NAME='job_uid'),
    'SELECT 1',
    'ALTER TABLE crm_invoices ADD COLUMN job_uid VARCHAR(24) NULL, ADD INDEX idx_invoices_job_uid (job_uid)'
  )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_customer_ledger_entries
SET @sql := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='crm_customer_ledger_entries' AND COLUMN_NAME='job_uid'),
    'SELECT 1',
    'ALTER TABLE crm_customer_ledger_entries ADD COLUMN job_uid VARCHAR(24) NULL, ADD INDEX idx_cle_job_uid (job_uid)'
  )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_vendor_ledger_entries
SET @sql := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='crm_vendor_ledger_entries' AND COLUMN_NAME='job_uid'),
    'SELECT 1',
    'ALTER TABLE crm_vendor_ledger_entries ADD COLUMN job_uid VARCHAR(24) NULL, ADD INDEX idx_vle_job_uid (job_uid)'
  )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_labour_ledger_entries
SET @sql := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='crm_labour_ledger_entries' AND COLUMN_NAME='job_uid'),
    'SELECT 1',
    'ALTER TABLE crm_labour_ledger_entries ADD COLUMN job_uid VARCHAR(24) NULL, ADD INDEX idx_lle_job_uid (job_uid)'
  )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_supplier_ledger_entries
SET @sql := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='crm_supplier_ledger_entries' AND COLUMN_NAME='job_uid'),
    'SELECT 1',
    'ALTER TABLE crm_supplier_ledger_entries ADD COLUMN job_uid VARCHAR(24) NULL, ADD INDEX idx_sle_job_uid (job_uid)'
  )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
