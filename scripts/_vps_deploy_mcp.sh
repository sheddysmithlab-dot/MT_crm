#!/bin/bash
set -euo pipefail
cd /opt/mt-crm
echo "=== files ==="
ls -la backend/mcp_server
grep -n MCP_ docker-compose.yml || true
grep -n mcp backend/requirements.txt || true

export JWT_SECRET="mtcrm-prod-secret-$(hostname)-2026"
export CORS_ORIGINS="https://crm.malwatrolley.com,https://crmws.malwatrolley.com,http://200.97.171.119:8015"
export SEED_ADMIN_EMAIL="admin@malwatrolley.com"
export SEED_ADMIN_PASSWORD="Malwa#8224"
export MTCRM_API_PORT=8015
export FORCE_DOCKER_MYSQL=0
export MCP_ALLOW_UNAUTHENTICATED=1

echo "=== docker compose build backend ==="
docker compose -p mt-crm up -d --build backend

echo "=== wait health ==="
for i in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:8015/api/health/live" >/tmp/mt-health.json 2>/dev/null; then
    echo "OK live:"
    cat /tmp/mt-health.json
    echo
    break
  fi
  echo "wait $i ..."
  sleep 3
done

echo "=== MCP health ==="
curl -fsS "http://127.0.0.1:8015/mcp-health" || true
echo
curl -fsS "https://crmws.malwatrolley.com/mcp-health" || true
echo

echo "=== logs (MCP lines) ==="
docker logs mt_crm_api --tail 80 2>&1 | grep -iE 'mcp|error|traceback' || true
docker compose -p mt-crm ps
