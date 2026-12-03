-- Fix: settlement IDs were truncated on VARCHAR(36) → Duplicate entry errors
-- (e.g. settle_{uuid}_{timestamp} → collide after MySQL truncate)
-- Run once on Hostinger / VPS MySQL.

ALTER TABLE crm_customer_ledger_entries
  MODIFY COLUMN id VARCHAR(64) NOT NULL;

-- Optional: widen related ref columns used with long keys
ALTER TABLE crm_customer_ledger_entries
  MODIFY COLUMN reference_id VARCHAR(64) NULL,
  MODIFY COLUMN ref_id VARCHAR(64) NULL;

-- Verify
-- SHOW COLUMNS FROM crm_customer_ledger_entries LIKE 'id';
