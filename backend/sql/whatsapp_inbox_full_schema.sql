-- =============================================================================
-- Malwa CRM — WhatsApp Inbox + AI pipeline (full schema)
-- Additive on Hostinger MySQL. Table prefix: wa_ (NOT crm_ → not in /resources)
-- Safe to re-run new CREATE TABLE IF NOT EXISTS blocks.
-- ALTER blocks: run once; if column exists, skip that statement.
-- =============================================================================

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------------
-- 1) AI settings (Settings → WhatsApp Extension → Connect with AI)
-- One active row per CRM (singleton). API key stored encrypted (ciphertext).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_ai_settings (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  provider VARCHAR(32) NOT NULL DEFAULT 'zai',
  -- zai | openai | gemini | anthropic | local
  model VARCHAR(128) NULL,
  -- default free: glm-4.5-flash
  vision_model VARCHAR(128) NULL,
  -- free image: glm-4.6v-flash
  stt_model VARCHAR(128) NULL,
  -- browser (FREE) | glm-asr-2512
  base_url VARCHAR(255) NULL,
  api_key_cipher TEXT NULL,
  api_key_hint VARCHAR(16) NULL,
  vision_enabled TINYINT(1) NOT NULL DEFAULT 1,
  stt_enabled TINYINT(1) NOT NULL DEFAULT 1,
  max_tokens INT NULL DEFAULT 4096,
  temperature DECIMAL(3,2) NULL DEFAULT 0.20,
  updated_by VARCHAR(191) NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Additive ALTERs for existing installs (skip if column already exists)
-- ALTER TABLE wa_ai_settings ADD COLUMN vision_model VARCHAR(128) NULL AFTER model;
-- ALTER TABLE wa_ai_settings ADD COLUMN stt_model VARCHAR(128) NULL AFTER vision_model;
-- ALTER TABLE wa_ai_settings ADD COLUMN base_url VARCHAR(255) NULL AFTER stt_model;

-- ---------------------------------------------------------------------------
-- 2) WhatsApp community group → CRM module map
-- e.g. group_name "Jobs" → target_module "jobs"
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_group_module_map (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  group_name VARCHAR(191) NOT NULL,
  group_name_norm VARCHAR(191) NOT NULL,
  -- lower(trim) for matching
  target_module VARCHAR(32) NOT NULL,
  -- jobs | accounts | customer | vendors | supplier | labour | other
  default_page VARCHAR(64) NULL,
  -- estimate | purchase | leads | …
  whatsapp_chat_id VARCHAR(128) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  notes VARCHAR(255) NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uq_wa_group_norm (group_name_norm),
  KEY ix_wa_group_module (target_module, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed community groups (ignore if already present)
INSERT IGNORE INTO wa_group_module_map
  (id, group_name, group_name_norm, target_module, default_page, is_active, created_at, updated_at)
VALUES
  (UUID(), 'Jobs', 'jobs', 'jobs', 'estimate', 1, UTC_TIMESTAMP(), UTC_TIMESTAMP()),
  (UUID(), 'Accounts', 'accounts', 'accounts', 'purchase', 1, UTC_TIMESTAMP(), UTC_TIMESTAMP()),
  (UUID(), 'Customer', 'customer', 'customer', 'leads', 1, UTC_TIMESTAMP(), UTC_TIMESTAMP()),
  (UUID(), 'Vendors', 'vendors', 'vendors', 'details', 1, UTC_TIMESTAMP(), UTC_TIMESTAMP()),
  (UUID(), 'Supplier', 'supplier', 'supplier', 'details', 1, UTC_TIMESTAMP(), UTC_TIMESTAMP()),
  (UUID(), 'Employee', 'employee', 'labour', 'details', 1, UTC_TIMESTAMP(), UTC_TIMESTAMP());

-- ---------------------------------------------------------------------------
-- 3) Extend wa_captures for inbox + AI + routing
-- Run each ALTER once. Comment out lines that already exist on your DB.
-- ---------------------------------------------------------------------------

-- Chat / group routing
ALTER TABLE wa_captures ADD COLUMN chat_name VARCHAR(191) NULL AFTER chat_type;
ALTER TABLE wa_captures ADD COLUMN target_module VARCHAR(32) NULL AFTER chat_name;
ALTER TABLE wa_captures ADD COLUMN suggested_page VARCHAR(64) NULL AFTER target_module;

-- Media / AI text
ALTER TABLE wa_captures ADD COLUMN media_type VARCHAR(16) NULL DEFAULT 'text' AFTER message_text;
-- text | image | voice | pdf | mixed
ALTER TABLE wa_captures ADD COLUMN ocr_text MEDIUMTEXT NULL AFTER media_type;
ALTER TABLE wa_captures ADD COLUMN transcript_text MEDIUMTEXT NULL AFTER ocr_text;
ALTER TABLE wa_captures ADD COLUMN analysis_status VARCHAR(16) NULL DEFAULT 'none' AFTER transcript_text;
-- none | queued | analyzing | ready | failed
ALTER TABLE wa_captures ADD COLUMN analysis_error VARCHAR(512) NULL AFTER analysis_status;
ALTER TABLE wa_captures ADD COLUMN analyzed_at DATETIME NULL AFTER analysis_error;

-- AI structured detection
ALTER TABLE wa_captures ADD COLUMN ai_doc_type VARCHAR(64) NULL AFTER analyzed_at;
-- job_sheet | estimate | lead | delivery_challan | voucher | cash_receipt | …
ALTER TABLE wa_captures ADD COLUMN ai_confidence DECIMAL(5,4) NULL AFTER ai_doc_type;
ALTER TABLE wa_captures ADD COLUMN vehicle_no VARCHAR(64) NULL AFTER ai_confidence;
ALTER TABLE wa_captures ADD COLUMN vehicle_no_norm VARCHAR(64) NULL AFTER vehicle_no;
ALTER TABLE wa_captures ADD COLUMN extracted_json JSON NULL AFTER vehicle_no_norm;
-- full AI blob: fields, line items draft, match hints

-- Review / submit into CRM modules
ALTER TABLE wa_captures ADD COLUMN review_json JSON NULL AFTER extracted_json;
-- last edited form from WhatsApp Data popup
ALTER TABLE wa_captures ADD COLUMN submit_mode VARCHAR(16) NULL AFTER review_json;
-- new | addon
ALTER TABLE wa_captures ADD COLUMN submitted_module VARCHAR(32) NULL AFTER submit_mode;
ALTER TABLE wa_captures ADD COLUMN submitted_page VARCHAR(64) NULL AFTER submitted_module;
ALTER TABLE wa_captures ADD COLUMN module_record_id VARCHAR(191) NULL AFTER submitted_page;
ALTER TABLE wa_captures ADD COLUMN addon_record_ids JSON NULL AFTER module_record_id;
-- selected existing job/estimate ids when add-on

-- Status values (app-level): pending | analyzing | pending_review | approved | rejected | ignored
-- Keep existing status column; app writes new values going forward.

ALTER TABLE wa_captures ADD KEY ix_wa_captures_module_status (target_module, status, captured_at);
ALTER TABLE wa_captures ADD KEY ix_wa_captures_vehicle_norm (vehicle_no_norm);
ALTER TABLE wa_captures ADD KEY ix_wa_captures_analysis (analysis_status, created_at);
ALTER TABLE wa_captures ADD KEY ix_wa_captures_chat_name (chat_name);

-- ---------------------------------------------------------------------------
-- 4) Media files (image / voice / pdf) attached to a capture
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_capture_media (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  capture_id VARCHAR(36) NOT NULL,
  media_kind VARCHAR(16) NOT NULL,
  -- image | voice | pdf | other
  mime_type VARCHAR(128) NULL,
  file_name VARCHAR(255) NULL,
  storage_path VARCHAR(512) NOT NULL,
  -- relative path under uploads/wa_media/
  file_size INT NULL,
  sha256 VARCHAR(64) NULL,
  width INT NULL,
  height INT NULL,
  duration_ms INT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  KEY ix_wa_media_capture (capture_id),
  KEY ix_wa_media_sha (sha256),
  CONSTRAINT fk_wa_media_capture
    FOREIGN KEY (capture_id) REFERENCES wa_captures(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 5) Editable line items (Rate column) from review popup
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_capture_items (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  capture_id VARCHAR(36) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  work_name VARCHAR(512) NOT NULL,
  category VARCHAR(128) NULL,
  qty DECIMAL(18,4) NOT NULL DEFAULT 1,
  unit VARCHAR(32) NULL DEFAULT 'pcs',
  rate DECIMAL(18,4) NOT NULL DEFAULT 0,
  amount DECIMAL(18,4) NOT NULL DEFAULT 0,
  notes VARCHAR(512) NULL,
  source VARCHAR(32) NULL DEFAULT 'manual',
  -- ai | rate_memory | manual | ocr
  rate_memory_id VARCHAR(191) NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  KEY ix_wa_items_capture (capture_id),
  CONSTRAINT fk_wa_items_capture
    FOREIGN KEY (capture_id) REFERENCES wa_captures(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 6) Submit / approve audit (New Entry vs Add-on)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_capture_submissions (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  capture_id VARCHAR(36) NOT NULL,
  mode VARCHAR(16) NOT NULL,
  -- new | addon
  target_module VARCHAR(32) NOT NULL,
  target_page VARCHAR(64) NOT NULL,
  vehicle_no VARCHAR(64) NULL,
  vehicle_no_norm VARCHAR(64) NULL,
  payload_json JSON NOT NULL,
  -- full form + items at submit time
  result_record_ids JSON NULL,
  -- created or updated CRM row ids
  status VARCHAR(16) NOT NULL DEFAULT 'queued',
  -- queued | applied | failed
  error_message VARCHAR(512) NULL,
  submitted_by VARCHAR(191) NULL,
  submitted_at DATETIME NOT NULL,
  applied_at DATETIME NULL,
  KEY ix_wa_sub_capture (capture_id),
  KEY ix_wa_sub_module (target_module, target_page, submitted_at),
  KEY ix_wa_sub_vehicle (vehicle_no_norm),
  CONSTRAINT fk_wa_sub_capture
    FOREIGN KEY (capture_id) REFERENCES wa_captures(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- 7) Optional AI analysis job queue (async worker)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wa_analysis_jobs (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  capture_id VARCHAR(36) NOT NULL,
  job_type VARCHAR(32) NOT NULL DEFAULT 'full',
  -- full | ocr | stt | classify
  status VARCHAR(16) NOT NULL DEFAULT 'queued',
  -- queued | running | done | failed
  attempts INT NOT NULL DEFAULT 0,
  locked_at DATETIME NULL,
  locked_by VARCHAR(64) NULL,
  last_error VARCHAR(512) NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  KEY ix_wa_aj_status (status, created_at),
  KEY ix_wa_aj_capture (capture_id),
  CONSTRAINT fk_wa_aj_capture
    FOREIGN KEY (capture_id) REFERENCES wa_captures(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- Verify
-- SHOW TABLES LIKE 'wa_%';
-- DESCRIBE wa_captures;
-- SELECT * FROM wa_group_module_map;
-- =============================================================================
