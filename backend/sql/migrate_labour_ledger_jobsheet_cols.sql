-- Additive columns for labour ledger (job-sheet parity with vendor ledger)
USE malwa_crm;

SET @t='crm_labour_ledger_entries';

SET @c='vehicle_no'; SET @ddl='varchar(64) NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c='wheeler'; SET @ddl='varchar(64) NULL';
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

SET @c='data_json'; SET @ddl='JSON NULL';
SET @exist:=(SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=@t AND COLUMN_NAME=@c);
SET @sql:=IF(@exist=0, CONCAT('ALTER TABLE `',@t,'` ADD COLUMN `',@c,'` ',@ddl), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
