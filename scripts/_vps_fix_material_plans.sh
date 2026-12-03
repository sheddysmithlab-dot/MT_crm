#!/bin/bash
set -euo pipefail
SQL=/opt/mt-crm/backend/sql/material_plans.sql
echo "=== apply SQL ==="
docker exec -i mt_crm_mysql mysql -uroot -pmtcrm_root_change_me malwa_crm < "$SQL"
echo "=== describe ==="
docker exec mt_crm_mysql mysql -uroot -pmtcrm_root_change_me malwa_crm -e "SHOW TABLES LIKE 'crm_material_plans'; DESCRIBE crm_material_plans;"
echo "=== restart API ==="
docker restart mt_crm_api
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8015/api/health/live >/tmp/mt-live.json 2>/dev/null; then
    echo "OK live: $(cat /tmp/mt-live.json)"
    break
  fi
  echo "wait $i"
  sleep 2
done
echo "=== resource check ==="
docker exec mt_crm_api python - <<'PY'
from app.db.registry import RESOURCE_MODELS
print("material_plans" in RESOURCE_MODELS)
print(RESOURCE_MODELS.get("material_plans"))
PY
curl -fsS http://127.0.0.1:8015/api/resources | tr ',' '\n' | grep material || true
