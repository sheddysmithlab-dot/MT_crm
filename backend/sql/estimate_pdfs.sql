-- Job PDFs (estimate / labour_bill / invoice) shared via WhatsApp download links.
CREATE TABLE IF NOT EXISTS crm_estimate_pdfs (
  id           VARCHAR(36)  NOT NULL PRIMARY KEY,
  token        VARCHAR(64)  NOT NULL,
  filename     VARCHAR(255),
  doc_type     VARCHAR(32)  DEFAULT 'estimate',
  vehicle_no   VARCHAR(64),
  party_name   VARCHAR(255),
  estimate_id  VARCHAR(36),
  reference_id VARCHAR(36),
  phone        VARCHAR(32),
  mime_type    VARCHAR(100) DEFAULT 'application/pdf',
  file_size    INT          DEFAULT 0,
  content      LONGBLOB     NOT NULL,
  created_at   DATETIME,
  updated_at   DATETIME,
  deleted_at   DATETIME     DEFAULT NULL,
  synced_from  VARCHAR(50)  DEFAULT 'server',
  UNIQUE KEY uq_estimate_pdf_token (token),
  INDEX idx_vehicle (vehicle_no),
  INDEX idx_estimate (estimate_id),
  INDEX idx_doc_type (doc_type),
  INDEX idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
