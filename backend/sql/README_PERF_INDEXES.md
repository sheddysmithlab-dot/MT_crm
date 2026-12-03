# Additive MySQL indexes (Hostinger)

Run against the **Hostinger** `malwa_crm` database (do not move DB to VPS).

```bash
# From a machine that can reach Hostinger MySQL:
mysql -h YOUR_HOST -u USER -p malwa_crm < backend/sql/perf_additive_indexes.sql
```

Or paste into phpMyAdmin SQL tab.

Script is idempotent: skips indexes that already exist.

Verify:

```sql
SHOW INDEX FROM crm_jobs;
SHOW INDEX FROM crm_inspections;
SHOW INDEX FROM crm_customers;
EXPLAIN SELECT id FROM crm_jobs WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 100;
```

Expected: after deploy, measure `X-Response-Time-Ms` and `/api/health/perf`. Record numbers in [docs/performance-changelog.md](../docs/performance-changelog.md).
