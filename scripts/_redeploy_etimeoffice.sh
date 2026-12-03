#!/bin/bash
set -euo pipefail
cd /opt/mt-crm
set -a
# shellcheck disable=SC1091
source .env
set +a
export ETIMEOFFICE_ENABLED=true
export ETIMEOFFICE_CORP_ID=malwatrolley
export ETIMEOFFICE_USERNAME=malwatrolley
export ETIMEOFFICE_PASSWORD='Malwa@822'
export ETIMEOFFICE_AUTO_SYNC=true
export ETIMEOFFICE_SYNC_INTERVAL_MIN=30
export MTCRM_API_PORT=8015

echo "=== recreate backend ==="
docker compose -p mt-crm up -d --force-recreate backend

echo "=== wait health ==="
for i in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:8015/api/health/live" >/dev/null 2>&1; then
    echo "HEALTH_OK"
    curl -fsS "http://127.0.0.1:8015/api/health/live"; echo
    break
  fi
  echo "wait $i ..."
  sleep 2
done

echo "=== env check ==="
docker exec mt_crm_api bash -c "tr '\0' '\n' < /proc/1/environ | grep ETIMEOFFICE | sed 's/PASSWORD=.*/PASSWORD=***/'" || true

echo "=== openapi path ==="
curl -fsS "http://127.0.0.1:8015/api/openapi.json" | python3 -c "import sys,json; d=json.load(sys.stdin); print([p for p in d.get('paths',{}) if 'etimeoffice' in p])"

echo "=== logs ==="
docker logs mt_crm_api --tail 60 2>&1 | grep -iE 'etimeoffice|error|traceback|Uvicorn running' | tail -30 || true
