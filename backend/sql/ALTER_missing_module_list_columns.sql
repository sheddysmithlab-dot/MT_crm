-- =============================================================================
-- SEPARATE SQL: missing list/form columns for CRM modules
-- DB: malwa_crm
-- Safe: ADD COLUMN only (no DROP). Re-run friendly via information_schema guard.
--
-- Prefer running inside API container:
--   python -m scripts.migrate_missing_module_lists
-- This file is the manual / phpMyAdmin fallback for key tables.
-- Full generated set appears as ALTER_missing_module_list_columns.generated.sql
-- after the Python migrator runs once.
-- =============================================================================

USE malwa_crm;

-- Helper pattern (repeat per column):
-- SET @exist := (SELECT COUNT(*) FROM information_schema.COLUMNS
--   WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='crm_X' AND COLUMN_NAME='Y');
-- SET @sql := IF(@exist=0,'ALTER TABLE `crm_X` ADD COLUMN `Y` ... NULL','SELECT 1');
-- PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── Vendor ledger ────────────────────────────────────────────────────────────
SET @t='crm_vendor_ledger_entries';
SET @c='vendor_id'; SET @ddl='varchar(36) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='entry_date'; SET @ddl='varchar(32) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='vehicle_no'; SET @ddl='varchar(64) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='owner_name'; SET @ddl='varchar(255) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='work'; SET @ddl='text NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='particulars'; SET @ddl='text NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='debit_amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='credit_amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='wheeler'; SET @ddl='varchar(64) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='data_json'; SET @ddl='JSON NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── Labour ledger / attendance ───────────────────────────────────────────────
SET @t='crm_labour_ledger_entries';
SET @c='labour_id'; SET @ddl='varchar(36) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='entry_date'; SET @ddl='varchar(32) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='particulars'; SET @ddl='text NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='debit_amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='credit_amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @t='crm_labour_attendance';
SET @c='labour_id'; SET @ddl='varchar(36) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='attendance_date'; SET @ddl='varchar(32) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='hours_worked'; SET @ddl='decimal(10,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='payment_amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── Supplier ledger ──────────────────────────────────────────────────────────
SET @t='crm_supplier_ledger_entries';
SET @c='supplier_id'; SET @ddl='varchar(36) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='entry_date'; SET @ddl='varchar(32) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='particulars'; SET @ddl='text NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='debit_amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='credit_amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── Customer ledger extras ───────────────────────────────────────────────────
SET @t='crm_customer_ledger_entries';
SET @c='entry_date'; SET @ddl='varchar(32) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='description'; SET @ddl='text NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='type'; SET @ddl='varchar(64) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='debit_amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='credit_amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── Accounts / payments / branches (sample critical list fields) ─────────────
SET @t='crm_accounts';
SET @c='code'; SET @ddl='varchar(64) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='name'; SET @ddl='varchar(255) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='type'; SET @ddl='varchar(64) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @t='crm_payments';
SET @c='amount'; SET @ddl='decimal(15,2) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='date'; SET @ddl='varchar(32) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='customer_id'; SET @ddl='varchar(36) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @t='crm_branches';
SET @c='name'; SET @ddl='varchar(255) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='code'; SET @ddl='varchar(64) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- NOTE: Complete column set for ALL module list tables lives in
-- models_module_lists.py — run Python migrator for full coverage.
