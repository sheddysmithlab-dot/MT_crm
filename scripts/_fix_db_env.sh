#!/bin/bash
set -euo pipefail
echo "=== compose/env files ==="
grep -E 'FORCE_DOCKER|DATABASE_URL' /opt/mt-crm/docker-compose.yml 2>/dev/null | head -20 || true
ls /opt/mt-crm/.env /opt/mt-crm/.env.docker 2>/dev/null || true
grep -E 'FORCE_DOCKER|DATABASE_URL' /opt/mt-crm/.env /opt/mt-crm/.env.docker 2>/dev/null | sed -E 's#://[^:]+:[^@]+@#://***:***@#' || true

echo "=== PID1 (uvicorn) environ ==="
docker exec mt_crm_api tr '\0' '\n' < /proc/1/environ 2>/dev/null | grep -E 'FORCE_DOCKER|DATABASE_URL' | sed -E 's#://[^:]+:[^@]+@#://***:***@#' || \
  docker exec mt_crm_api bash -c "tr '\0' '\n' < /proc/1/environ | grep -E 'FORCE_DOCKER|DATABASE_URL'" | sed -E 's#://[^:]+:[^@]+@#://***:***@#'

echo "=== recreate with Hostinger DB ==="
cd /opt/mt-crm
# Keep existing Hostinger URL from compose/.env; force override off
if [ -f .env.docker ]; then
  set -a
  # shellcheck disable=SC1091
  source .env.docker
  set +a
fi
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

# Require Hostinger URL already configured
echo "DATABASE_URL host: $(echo "${DATABASE_URL:-}" | sed -E 's#.*@([^/]+)/.*#\1#')"
export FORCE_DOCKER_MYSQL=0
export MTCRM_API_PORT="${MTCRM_API_PORT:-8015}"
export MCP_ALLOW_UNAUTHENTICATED="${MCP_ALLOW_UNAUTHENTICATED:-1}"
export MCP_STREAM_PATH="${MCP_STREAM_PATH:-/}"
export CRM_API_BASE="${CRM_API_BASE:-http://127.0.0.1:8000}"

docker compose -p mt-crm up -d --force-recreate backend

for i in $(seq 1 40); do
  if curl -fsS http://127.0.0.1:8015/api/health/live >/dev/null 2>&1; then echo live; break; fi
  sleep 2
done

echo "=== PID1 after ==="
docker exec mt_crm_api bash -c "tr '\0' '\n' < /proc/1/environ | grep -E 'FORCE_DOCKER|DATABASE_URL'" | sed -E 's#://[^:]+:[^@]+@#://***:***@#'

echo '{"email":"sahil.malwatrolley@gmail.com","password":"Sahil123"}' >/tmp/sahil_login.json
curl -sS -X POST http://127.0.0.1:8015/api/auth/login-debug \
  -H 'Content-Type: application/json' --data-binary @/tmp/sahil_login.json
echo
curl -sS -o /tmp/s.out -w "login HTTP %{http_code}\n" -X POST http://127.0.0.1:8015/api/auth/login \
  -H 'Content-Type: application/json' --data-binary @/tmp/sahil_login.json
head -c 220 /tmp/s.out; echo
curl -fsS http://127.0.0.1:8015/mcp-health; echo
