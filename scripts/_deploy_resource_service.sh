#!/bin/bash
set -euo pipefail
echo "=== mounts ==="
docker inspect mt_crm_api --format '{{json .Mounts}}' | python3 -m json.tool | head -80
echo "=== host file ==="
ls -la /opt/mt-crm/backend/app/services/resource_service.py || true
cp -f /tmp/resource_service.py /opt/mt-crm/backend/app/services/resource_service.py
echo "=== copied to /opt/mt-crm ==="
grep -n "Soft-deleted rows still occupy\|allow revive via update" /opt/mt-crm/backend/app/services/resource_service.py | head
# Prefer host bind path; also try docker cp in case image has writable layer
docker cp /tmp/resource_service.py mt_crm_api:/app/app/services/resource_service.py 2>/tmp/dcp.err || cat /tmp/dcp.err
docker restart mt_crm_api
for i in 1 2 3 4 5 6 7 8 9 10 12 15; do
  if curl -fsS http://127.0.0.1:8015/api/health/live; then
    echo
    break
  fi
  sleep 2
done
# Confirm file inside container
docker exec mt_crm_api grep -n "Soft-deleted rows still occupy\|allow revive via update" /app/app/services/resource_service.py | head || true
