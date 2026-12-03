-- Labour Bill identity columns (party / phone / vehicle) — ensure on both tables.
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

-- Preferred table (Dexie store sell_challans → crm_sell_challans)
CALL mt_crm_add_col('crm_sell_challans', 'party_name', 'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'customer_name', 'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'phone', 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'contact_no', 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'vehicle_no', 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'data_json', 'JSON NULL');

-- Legacy table used by older SellChallan model
CALL mt_crm_add_col('crm_sellchallan', 'party_name', 'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_sellchallan', 'customer_name', 'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_sellchallan', 'phone', 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_sellchallan', 'contact_no', 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_sellchallan', 'vehicle_no', 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_sellchallan', 'data_json', 'JSON NULL');

DROP PROCEDURE IF EXISTS mt_crm_add_col;
