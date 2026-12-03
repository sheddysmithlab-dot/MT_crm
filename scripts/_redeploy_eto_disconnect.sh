#!/bin/bash
set -euo pipefail
cd /opt/mt-crm
docker compose -p mt-crm up -d --force-recreate backend
echo "=== wait health ==="
for i in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:8015/api/health/live" >/dev/null 2>&1; then
    echo "HEALTH_OK"
    break
  fi
  echo "wait $i ..."
  sleep 2
done
echo "=== openapi etimeoffice paths ==="
curl -fsS "http://127.0.0.1:8015/api/openapi.json" -o /tmp/openapi_eto.json
python3 -c 'import json; d=json.load(open("/tmp/openapi_eto.json")); print([p for p in d.get("paths",{}) if "etimeoffice" in p])'
ls -la /opt/mt-crm/backend/app/services/etimeoffice_runtime.py
grep -n "disconnect\|etimeoffice_runtime" /opt/mt-crm/backend/app/api/routes/etimeoffice.py | head -20
