# Database = malwa_crm_full_schema.sql (source of truth)

## Files
- `backend/sql/malwa_crm_full_schema.sql` — complete CRM schema (all modules)
- `backend/sql/malwa_crm_Data_base.sql` — same file (MySQL docker init mount)
- Root `malwa_crm_full_schema.sql` — project copy

## How backend connects
1. Startup runs `scripts/apply_full_schema.py` → `CREATE TABLE IF NOT EXISTS` for every `crm_*` table
2. `adopt_full_schema_models()` reflects live columns into `RESOURCE_MODELS`
3. Generic CRUD `/api/resources/{store}` uses those models (same fields as SQL)

## Store → table
| Dexie store | MySQL table |
|-------------|-------------|
| `customers` | `crm_customers` |
| `syncQueue` | `crm_sync_queue` |
| `challans` / `challan` | **separate** `crm_challans` / `crm_challan` |
| `gst_ledger` / `gstledger` | **separate** tables |
| `sell_challans` / `sellchallan` | **separate** tables |

## Apply manually
```bash
# inside API container
python -m scripts.apply_full_schema
python -c "from app.db.registry import adopt_full_schema_models; print(adopt_full_schema_models())"
```

## Fresh MySQL volume
Docker mounts `malwa_crm_Data_base.sql` into `docker-entrypoint-initdb.d` on first boot.
Existing volumes: entrypoint still applies IF NOT EXISTS on every API start.
