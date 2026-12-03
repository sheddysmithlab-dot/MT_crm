-- Unified 28-day file vault: images, voice, PDF, documents (NOT JSON).
-- Bytes live on disk under uploads/file_vault/. MySQL keeps metadata only.

CREATE TABLE IF NOT EXISTS crm_file_vault (
  id             VARCHAR(36)  NOT NULL PRIMARY KEY,
  token          VARCHAR(64)  NOT NULL,
  source         VARCHAR(32)  NOT NULL,
  kind           VARCHAR(16)  NOT NULL,
  mime_type      VARCHAR(128) NULL,
  original_name  VARCHAR(255) NULL,
  storage_path   VARCHAR(512) NOT NULL,
  file_size      INT          DEFAULT 0,
  sha256         VARCHAR(64)  NULL,
  owner_table    VARCHAR(64)  NULL,
  owner_id       VARCHAR(191) NULL,
  module         VARCHAR(32)  NULL,
  created_by     VARCHAR(191) NULL,
  created_at     DATETIME     NOT NULL,
  expires_at     DATETIME     NOT NULL,
  deleted_at     DATETIME     NULL,
  UNIQUE KEY uq_file_vault_token (token),
  KEY ix_file_vault_expires (expires_at, deleted_at),
  KEY ix_file_vault_owner (owner_table, owner_id),
  KEY ix_file_vault_source (source, created_at),
  KEY ix_file_vault_sha (sha256)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
