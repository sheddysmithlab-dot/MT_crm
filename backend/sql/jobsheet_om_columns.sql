-- Incremental: jobsheet O&M sync columns (safe to skip if Duplicate column)
ALTER TABLE crm_jobsheets ADD COLUMN grand_total DECIMAL(15,2) DEFAULT 0;
ALTER TABLE crm_jobsheets ADD COLUMN discount DECIMAL(15,2) DEFAULT 0;
ALTER TABLE crm_jobsheets ADD COLUMN subtotal_inspection DECIMAL(15,2) DEFAULT 0;
ALTER TABLE crm_jobsheets ADD COLUMN subtotal_extra DECIMAL(15,2) DEFAULT 0;
ALTER TABLE crm_jobsheets ADD COLUMN inspection_items JSON;
ALTER TABLE crm_jobsheets ADD COLUMN extra_work JSON;
