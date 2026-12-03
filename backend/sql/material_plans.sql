-- Material Planning (Job Sheet) — isolated checklist + manual notes
-- Safe to re-run: CREATE TABLE IF NOT EXISTS

CREATE TABLE IF NOT EXISTS crm_material_plans (
  id              VARCHAR(36)   NOT NULL PRIMARY KEY,
  plan_no         VARCHAR(64),
  jobsheet_id     VARCHAR(36),
  vehicle_no      VARCHAR(64),
  party_name      VARCHAR(255),
  date            VARCHAR(32),
  plan_lines      JSON,
  notes           TEXT,
  data_json       JSON,
  created_at      DATETIME,
  updated_at      DATETIME,
  deleted_at      DATETIME      DEFAULT NULL,
  synced_from     VARCHAR(50)   DEFAULT 'local',
  INDEX idx_mp_jobsheet (jobsheet_id),
  INDEX idx_mp_vehicle  (vehicle_no),
  INDEX idx_mp_date     (date),
  INDEX idx_mp_plan_no  (plan_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
