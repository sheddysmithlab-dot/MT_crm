#!/bin/bash
set -euo pipefail
docker cp /tmp/_audit_all_ledgers_shanu_patterns.py mt_crm_api:/tmp/_audit_all_ledgers_shanu_patterns.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_audit_all_ledgers_shanu_patterns.py
