-- Fix: Job-sheet vendor/labour ledger IDs are composite keys like
--   {uuid}_{vehicle_no}_{date}_{timestamp}  (often 70–83 chars)
-- Older schema used VARCHAR(36) so Electron push to MySQL silently failed
-- ("Data too long for column 'id'") — C:/malwa-crm Data_base never reached SQL.
-- Run once on Hostinger / VPS MySQL (or let Electron ensureSyncSchema widen automatically).

ALTER TABLE crm_vendor_ledger_entries
  MODIFY COLUMN id VARCHAR(191) NOT NULL,
  MODIFY COLUMN reference_id VARCHAR(191) NULL;

ALTER TABLE crm_labour_ledger_entries
  MODIFY COLUMN id VARCHAR(191) NOT NULL,
  MODIFY COLUMN reference_id VARCHAR(191) NULL;

ALTER TABLE crm_customer_ledger_entries
  MODIFY COLUMN id VARCHAR(191) NOT NULL,
  MODIFY COLUMN reference_id VARCHAR(191) NULL,
  MODIFY COLUMN ref_id VARCHAR(191) NULL;

-- Verify:
-- SHOW COLUMNS FROM crm_vendor_ledger_entries LIKE 'id';
