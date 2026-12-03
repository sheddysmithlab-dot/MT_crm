-- Final Settled Amount — typed columns on labour-bill / invoice / cash receipt tables.
-- Run in phpMyAdmin (or mysql CLI) on the CRM database.
-- Safe to re-run: only adds missing columns.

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

-- Preferred labour-bill table
CALL mt_crm_add_col('crm_sell_challans', 'final_settled_amount', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sell_challans', 'payment_received', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sell_challans', 'due_amount', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sell_challans', 'balance_due', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sell_challans', 'total', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sell_challans', 'data_json', 'JSON NULL');

-- Legacy table name used by older SellChallan model
CALL mt_crm_add_col('crm_sellchallan', 'final_settled_amount', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sellchallan', 'payment_received', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sellchallan', 'due_amount', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sellchallan', 'balance_due', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sellchallan', 'total', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sellchallan', 'data_json', 'JSON NULL');

CALL mt_crm_add_col('crm_invoices', 'final_settled_amount', 'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_cash_receipts', 'final_settled_amount', 'DECIMAL(15,2) DEFAULT 0');

DROP PROCEDURE IF EXISTS mt_crm_add_col;
