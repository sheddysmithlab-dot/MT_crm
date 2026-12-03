-- Add lead source column (website / referral / …)
ALTER TABLE crm_customers
  ADD COLUMN IF NOT EXISTS source VARCHAR(64) NULL DEFAULT NULL AFTER notes;
