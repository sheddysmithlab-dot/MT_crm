-- ================================================================
--  O&M MODULE — safe migrate (skip columns that already exist)
--  DB: malwa_crm
--  Re-run safe: no #1060 Duplicate column errors
-- ================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DELIMITER $$

DROP PROCEDURE IF EXISTS mt_crm_add_col$$
CREATE PROCEDURE mt_crm_add_col(
  IN p_table  VARCHAR(64),
  IN p_column VARCHAR(64),
  IN p_def    VARCHAR(512)
)
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME   = p_table
      AND COLUMN_NAME  = p_column
  ) THEN
    SET @sql = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_column, '` ', p_def);
    PREPARE stmt FROM @sql;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$

DELIMITER ;

-- ----------------------------------------------------------------
-- 1) Assigned Manager + O&M fields on existing tables
-- ----------------------------------------------------------------

CALL mt_crm_add_col('crm_jobs', 'assignedManagerId',    'VARCHAR(36) NULL');
CALL mt_crm_add_col('crm_jobs', 'assignedManagerName',  'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_jobs', 'assignedManagerPhone', 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobs', 'contact_no',           'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobs', 'phone',                'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobs', 'om_stage',             'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobs', 'om_status',            'VARCHAR(50) NULL');

CALL mt_crm_add_col('crm_jobsheets', 'contact_no',            'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobsheets', 'phone',                 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobsheets', 'wheeler',               'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobsheets', 'work_order_no',         'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobsheets', 'work_order_generated',  'TINYINT(1) DEFAULT 0');
CALL mt_crm_add_col('crm_jobsheets', 'work_order_at',         'DATETIME NULL');

CALL mt_crm_add_col('crm_jobsheet_items', 'workOrder',         'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobsheet_items', 'work_order_type',   'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobsheet_items', 'assignedTo',        'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_jobsheet_items', 'assigned_to',       'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_jobsheet_items', 'assigned_to_id',    'VARCHAR(36) NULL');
CALL mt_crm_add_col('crm_jobsheet_items', 'assigned_to_type',  'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_jobsheet_items', 'deadline',          'DATE NULL');
CALL mt_crm_add_col('crm_jobsheet_items', 'can_complete',      'TINYINT(1) NULL');

CALL mt_crm_add_col('crm_sell_challans', 'phone',                 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'contact_no',            'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'assignedManagerId',     'VARCHAR(36) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'assignedManagerName',   'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'assignedManagerPhone',  'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'final_settled_amount',  'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_sell_challans', 'jobId',                 'VARCHAR(36) NULL');
CALL mt_crm_add_col('crm_sell_challans', 'jobsheet_id',           'VARCHAR(36) NULL');

CALL mt_crm_add_col('crm_invoices', 'phone',                 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_invoices', 'contact_no',            'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_invoices', 'assignedManagerId',     'VARCHAR(36) NULL');
CALL mt_crm_add_col('crm_invoices', 'assignedManagerName',   'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_invoices', 'assignedManagerPhone',  'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_invoices', 'final_settled_amount',  'DECIMAL(15,2) DEFAULT 0');
CALL mt_crm_add_col('crm_invoices', 'jobId',                 'VARCHAR(36) NULL');

CALL mt_crm_add_col('crm_challans', 'phone',                 'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_challans', 'contact_no',            'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_challans', 'assignedManagerId',     'VARCHAR(36) NULL');
CALL mt_crm_add_col('crm_challans', 'assignedManagerName',   'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_challans', 'assignedManagerPhone',  'VARCHAR(50) NULL');

CALL mt_crm_add_col('crm_challan', 'assignedManagerId',     'VARCHAR(36) NULL');
CALL mt_crm_add_col('crm_challan', 'assignedManagerName',   'VARCHAR(255) NULL');
CALL mt_crm_add_col('crm_challan', 'assignedManagerPhone',  'VARCHAR(50) NULL');

CALL mt_crm_add_col('crm_estimates', 'phone',      'VARCHAR(50) NULL');
CALL mt_crm_add_col('crm_estimates', 'contact_no', 'VARCHAR(50) NULL');

DROP PROCEDURE IF EXISTS mt_crm_add_col;

-- ================================================================
-- 2) Work Orders (Job Sheet → Work Order Generate → O&M)
-- ================================================================

CREATE TABLE IF NOT EXISTS crm_work_orders (
  id                       VARCHAR(36)   NOT NULL PRIMARY KEY,
  work_order_no            VARCHAR(50),
  jobId                    VARCHAR(36),
  jobsheet_id              VARCHAR(36),
  estimate_id              VARCHAR(36),
  vehicle_no               VARCHAR(50),
  party_name               VARCHAR(255),
  customer_name            VARCHAR(255),
  contact_no               VARCHAR(50),
  phone                    VARCHAR(50),
  wheeler                  VARCHAR(50),
  date                     DATE,
  year                     SMALLINT,
  month                    TINYINT,
  week_of_year             TINYINT,
  week_start               DATE,
  week_end                 DATE,
  period_label             VARCHAR(50),
  status                   VARCHAR(50)   DEFAULT 'open',
  assignedManagerId        VARCHAR(36),
  assignedManagerName      VARCHAR(255),
  assignedManagerPhone     VARCHAR(50),
  work_order_type          VARCHAR(50),
  assignee_name            VARCHAR(255),
  assignee_id              VARCHAR(36),
  assignee_type            VARCHAR(50),
  deadline                 DATE,
  can_complete             TINYINT(1),
  items                    JSON,
  notes                    TEXT,
  pdf_path                 VARCHAR(500),
  source                   VARCHAR(50)   DEFAULT 'jobsheet',
  om_visible               TINYINT(1)    DEFAULT 1,
  createdAt                DATETIME,
  created_at               DATETIME,
  updated_at               DATETIME,
  deleted_at               DATETIME      DEFAULT NULL,
  synced_from              VARCHAR(50)   DEFAULT 'local',
  INDEX idx_job          (jobId),
  INDEX idx_jobsheet     (jobsheet_id),
  INDEX idx_vehicle      (vehicle_no),
  INDEX idx_date         (date),
  INDEX idx_year_month   (year, month),
  INDEX idx_week         (year, week_of_year),
  INDEX idx_manager      (assignedManagerName),
  INDEX idx_status       (status),
  INDEX idx_wo_no        (work_order_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS crm_work_order_items (
  id                       VARCHAR(36)   NOT NULL PRIMARY KEY,
  work_order_id            VARCHAR(36)   NOT NULL,
  jobsheet_item_id         VARCHAR(36),
  description              TEXT,
  qty                      DECIMAL(15,3) DEFAULT 0,
  quantity                 DECIMAL(15,3) DEFAULT 0,
  rate                     DECIMAL(15,2) DEFAULT 0,
  amount                   DECIMAL(15,2) DEFAULT 0,
  total                    DECIMAL(15,2) DEFAULT 0,
  workOrder                VARCHAR(50),
  work_order_type          VARCHAR(50),
  assignedTo               VARCHAR(255),
  assigned_to              VARCHAR(255),
  assigned_to_id           VARCHAR(36),
  assigned_to_type         VARCHAR(50),
  deadline                 DATE,
  can_complete             TINYINT(1),
  sort_order               INT           DEFAULT 0,
  created_at               DATETIME,
  updated_at               DATETIME,
  deleted_at               DATETIME      DEFAULT NULL,
  synced_from              VARCHAR(50)   DEFAULT 'local',
  INDEX idx_work_order (work_order_id),
  INDEX idx_assignee   (assigned_to_id),
  INDEX idx_type       (work_order_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 3) O&M Recent Jobs (month / week filter board)
-- ================================================================

CREATE TABLE IF NOT EXISTS crm_om_recent_jobs (
  id                       VARCHAR(36)   NOT NULL PRIMARY KEY,
  work_order_id            VARCHAR(36),
  work_order_no            VARCHAR(50),
  jobId                    VARCHAR(36),
  jobsheet_id              VARCHAR(36),
  estimate_id              VARCHAR(36),
  stage                    VARCHAR(50),
  status                   VARCHAR(50),
  date                     DATE,
  year                     SMALLINT,
  month                    TINYINT,
  week_of_year             TINYINT,
  week_start               DATE,
  week_end                 DATE,
  vehicle_no               VARCHAR(50),
  party_name               VARCHAR(255),
  customer_name            VARCHAR(255),
  contact_no               VARCHAR(50),
  phone                    VARCHAR(50),
  assignedManagerId        VARCHAR(36),
  assignedManagerName      VARCHAR(255),
  assignedManagerPhone     VARCHAR(50),
  amount                   DECIMAL(15,2) DEFAULT 0,
  final_settled_amount     DECIMAL(15,2) DEFAULT 0,
  is_fault                 TINYINT(1)    DEFAULT 0,
  incentive_amount         DECIMAL(15,2) DEFAULT 0,
  incentive_rate           DECIMAL(5,4)  DEFAULT 0.0100,
  source_store             VARCHAR(50),
  source_id                VARCHAR(36),
  notes                    TEXT,
  created_at               DATETIME,
  updated_at               DATETIME,
  deleted_at               DATETIME      DEFAULT NULL,
  synced_from              VARCHAR(50)   DEFAULT 'local',
  INDEX idx_date         (date),
  INDEX idx_year_month   (year, month),
  INDEX idx_week         (year, week_of_year),
  INDEX idx_status       (status),
  INDEX idx_stage        (stage),
  INDEX idx_vehicle      (vehicle_no),
  INDEX idx_manager      (assignedManagerName),
  INDEX idx_work_order   (work_order_id),
  INDEX idx_source       (source_store, source_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ================================================================
-- 4) Incentive Report
-- ================================================================

CREATE TABLE IF NOT EXISTS crm_incentive_reports (
  id                       VARCHAR(36)   NOT NULL PRIMARY KEY,
  report_no                VARCHAR(50),
  year                     SMALLINT      NOT NULL,
  month                    TINYINT       NOT NULL,
  month_label              VARCHAR(20),
  week_of_year             TINYINT       NULL,
  week_start               DATE,
  week_end                 DATE,
  manager_filter           VARCHAR(255),
  assignedManagerId        VARCHAR(36),
  assignedManagerName      VARCHAR(255),
  total_jobs               INT           DEFAULT 0,
  total_amount             DECIMAL(15,2) DEFAULT 0,
  total_incentive          DECIMAL(15,2) DEFAULT 0,
  incentive_rate           DECIMAL(5,4)  DEFAULT 0.0100,
  fault_count              INT           DEFAULT 0,
  status                   VARCHAR(50)   DEFAULT 'draft',
  generated_by             VARCHAR(36),
  generated_by_name        VARCHAR(255),
  notes                    TEXT,
  png_path                 VARCHAR(500),
  created_at               DATETIME,
  updated_at               DATETIME,
  deleted_at               DATETIME      DEFAULT NULL,
  synced_from              VARCHAR(50)   DEFAULT 'local',
  INDEX idx_period   (year, month),
  INDEX idx_week     (year, week_of_year),
  INDEX idx_manager  (assignedManagerName),
  INDEX idx_report   (report_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS crm_incentive_report_lines (
  id                       VARCHAR(36)   NOT NULL PRIMARY KEY,
  report_id                VARCHAR(36)   NOT NULL,
  line_no                  INT           DEFAULT 0,
  source_store             VARCHAR(50),
  source_id                VARCHAR(36),
  vehicle_no               VARCHAR(50),
  party_name               VARCHAR(255),
  customer_name            VARCHAR(255),
  status                   VARCHAR(50),
  date                     DATE,
  assignedManagerId        VARCHAR(36),
  assignedManagerName      VARCHAR(255),
  assignedManagerPhone     VARCHAR(50),
  amount                   DECIMAL(15,2) DEFAULT 0,
  final_settled_amount     DECIMAL(15,2) DEFAULT 0,
  is_fault                 TINYINT(1)    DEFAULT 0,
  incentive_eligible       TINYINT(1)    DEFAULT 1,
  incentive_amount         DECIMAL(15,2) DEFAULT 0,
  incentive_rate           DECIMAL(5,4)  DEFAULT 0.0100,
  challan_no               VARCHAR(50),
  invoice_no               VARCHAR(50),
  created_at               DATETIME,
  updated_at               DATETIME,
  deleted_at               DATETIME      DEFAULT NULL,
  synced_from              VARCHAR(50)   DEFAULT 'local',
  INDEX idx_report   (report_id),
  INDEX idx_vehicle  (vehicle_no),
  INDEX idx_manager  (assignedManagerName),
  INDEX idx_source   (source_store, source_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS crm_incentive_report_updates (
  id                       VARCHAR(36)   NOT NULL PRIMARY KEY,
  report_id                VARCHAR(36)   NOT NULL,
  line_no                  INT           DEFAULT 0,
  change_type              VARCHAR(50),
  event_date               DATE,
  estimate_date            DATE,
  vehicle_no               VARCHAR(50),
  party_name               VARCHAR(255),
  challan_no               VARCHAR(50),
  receipt_no               VARCHAR(50),
  source_id                VARCHAR(36),
  amount                   DECIMAL(15,2) DEFAULT 0,
  balance_due              DECIMAL(15,2) DEFAULT 0,
  assignedManagerName      VARCHAR(255),
  created_at               DATETIME,
  updated_at               DATETIME,
  deleted_at               DATETIME      DEFAULT NULL,
  synced_from              VARCHAR(50)   DEFAULT 'local',
  INDEX idx_report   (report_id),
  INDEX idx_event    (event_date),
  INDEX idx_vehicle  (vehicle_no),
  INDEX idx_manager  (assignedManagerName)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS crm_incentive_report_party_dues (
  id                       VARCHAR(36)   NOT NULL PRIMARY KEY,
  report_id                VARCHAR(36)   NOT NULL,
  line_no                  INT           DEFAULT 0,
  party_name               VARCHAR(255),
  phone                    VARCHAR(50),
  due_amount               DECIMAL(15,2) DEFAULT 0,
  vehicle_count            INT           DEFAULT 0,
  assignedManagerName      VARCHAR(255),
  created_at               DATETIME,
  updated_at               DATETIME,
  deleted_at               DATETIME      DEFAULT NULL,
  synced_from              VARCHAR(50)   DEFAULT 'local',
  INDEX idx_report   (report_id),
  INDEX idx_party    (party_name),
  INDEX idx_manager  (assignedManagerName)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- Done. Existing columns are skipped; missing ones are added; tables created if needed.
