-- Additive performance indexes for Malwa CRM (Hostinger MySQL)
-- Safe / idempotent. Uses real crm_* table names from models.
-- Does NOT redesign schema.

SET @db := DATABASE();

-- Macro-style: for each table create (deleted_at, updated_at) if missing

-- crm_inspections
SET @t := 'crm_inspections';
SET @i := 'idx_insp_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @i := 'idx_insp_status_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`status`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_estimates
SET @t := 'crm_estimates';
SET @i := 'idx_est_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_jobsheets
SET @t := 'crm_jobsheets';
SET @i := 'idx_js_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_invoices
SET @t := 'crm_invoices';
SET @i := 'idx_inv_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_challan
SET @t := 'crm_challan';
SET @i := 'idx_challan_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_sellchallan
SET @t := 'crm_sellchallan';
SET @i := 'idx_sellchallan_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_cash_receipts
SET @t := 'crm_cash_receipts';
SET @i := 'idx_cash_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_customers
SET @t := 'crm_customers';
SET @i := 'idx_cust_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_customer_ledger_entries
SET @t := 'crm_customer_ledger_entries';
SET @i := 'idx_cle_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_vendor_ledger_entries
SET @t := 'crm_vendor_ledger_entries';
SET @i := 'idx_vle_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_labour_ledger_entries
SET @t := 'crm_labour_ledger_entries';
SET @i := 'idx_lle_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_supplier_ledger_entries
SET @t := 'crm_supplier_ledger_entries';
SET @i := 'idx_sle_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_users
SET @t := 'crm_users';
SET @i := 'idx_users_deleted_status';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`status`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_customer_jobs (list module)
SET @t := 'crm_customer_jobs';
SET @i := 'idx_cjobs_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- crm_jobs
SET @t := 'crm_jobs';
SET @i := 'idx_jobs_deleted_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`deleted_at`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @i := 'idx_jobs_status_updated';
SET @sql := (SELECT IF(EXISTS(SELECT 1 FROM information_schema.statistics WHERE table_schema=@db AND table_name=@t AND index_name=@i),'SELECT 1',CONCAT('CREATE INDEX `',@i,'` ON `',@t,'` (`status`,`updated_at`)')));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
