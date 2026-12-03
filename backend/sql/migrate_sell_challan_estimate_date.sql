-- Labour bill estimate date follows the estimate date.
-- Run in phpMyAdmin on CRM MySQL. Safe to re-run.

DELIMITER //
DROP PROCEDURE IF EXISTS mt_crm_add_col //
CREATE PROCEDURE mt_crm_add_col(IN p_table VARCHAR(64), IN p_col VARCHAR(64), IN p_def VARCHAR(255))
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table AND COLUMN_NAME = p_col
  ) THEN
    SET @sql = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_col, '` ', p_def);
    PREPARE stmt FROM @sql;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END //
DELIMITER ;

CALL mt_crm_add_col('crm_sell_challans', 'estimate_date', 'DATE NULL');

DROP PROCEDURE IF EXISTS mt_crm_add_col;
