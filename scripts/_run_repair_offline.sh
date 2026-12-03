#!/bin/bash
set -euo pipefail
docker cp /tmp/_repair_from_offline_crm.py mt_crm_api:/tmp/_repair_from_offline_crm.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_repair_from_offline_crm.py "$@"
