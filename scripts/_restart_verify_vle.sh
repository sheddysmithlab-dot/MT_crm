#!/bin/bash
set -euo pipefail
docker restart mt_crm_api
for i in $(seq 1 25); do
  if curl -fsS http://127.0.0.1:8015/api/health/live >/dev/null 2>&1; then
    echo HEALTH_OK
    break
  fi
  sleep 2
done
docker exec -e PYTHONPATH=/app -w /app mt_crm_api \
  python -c 'from app.services.resource_service import _find_job_sheet_ledger_twin; print("helper_ok")'
grep -n "_find_job_sheet_ledger_twin\|_JOB_SHEET_LEDGER_PARTY" /opt/mt-crm/backend/app/services/resource_service.py | head
