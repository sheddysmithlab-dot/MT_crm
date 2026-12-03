#!/bin/bash
set -euo pipefail
cd /opt/mt-crm

# Parse KEY=VALUE without sourcing (avoids broken comments/spaces in .env.docker)
get_env() {
  local key="$1" file="$2"
  grep -E "^${key}=" "$file" 2>/dev/null | tail -1 | cut -d= -f2- | sed -e 's/\r$//' -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

DATABASE_URL="$(get_env DATABASE_URL .env)"
if [ -z "$DATABASE_URL" ]; then
  DATABASE_URL="$(get_env DATABASE_URL .env.docker)"
fi
JWT_SECRET="$(get_env JWT_SECRET .env)"
if [ -z "$JWT_SECRET" ]; then
  JWT_SECRET="$(get_env JWT_SECRET .env.docker)"
fi
JWT_SECRET="${JWT_SECRET:-mtcrm-prod-secret-$(hostname)-2026}"

echo "Using DATABASE_URL host: $(echo "$DATABASE_URL" | sed -E 's#.*@([^/]+)/.*#\1#')"
echo "FORCE_DOCKER_MYSQL=0"

export DATABASE_URL
export FORCE_DOCKER_MYSQL=0
export JWT_SECRET
export CORS_ORIGINS="${CORS_ORIGINS:-https://crm.malwatrolley.com,https://crmws.malwatrolley.com,http://200.97.171.119:8015}"
export MTCRM_API_PORT=8015
export MCP_ALLOW_UNAUTHENTICATED=1
export MCP_STREAM_PATH=/
export CRM_API_BASE=http://127.0.0.1:8000

# Persist so future restarts keep Hostinger
if grep -q '^FORCE_DOCKER_MYSQL=' .env 2>/dev/null; then
  sed -i 's/^FORCE_DOCKER_MYSQL=.*/FORCE_DOCKER_MYSQL=0/' .env
else
  echo 'FORCE_DOCKER_MYSQL=0' >> .env
fi

docker compose -p mt-crm up -d --force-recreate backend

for i in $(seq 1 40); do
  if curl -fsS http://127.0.0.1:8015/api/health/live >/dev/null 2>&1; then echo live; break; fi
  echo wait "$i"; sleep 2
done

echo "=== PID1 ==="
docker exec mt_crm_api bash -c "tr '\0' '\n' < /proc/1/environ | grep -E 'FORCE_DOCKER|DATABASE_URL'" | sed -E 's#://[^:]+:[^@]+@#://***:***@#'

echo '{"email":"sahil.malwatrolley@gmail.com","password":"Sahil123"}' >/tmp/sahil_login.json
echo "=== login-debug ==="
curl -sS -X POST http://127.0.0.1:8015/api/auth/login-debug \
  -H 'Content-Type: application/json' --data-binary @/tmp/sahil_login.json
echo
echo "=== login ==="
curl -sS -o /tmp/s.out -w "HTTP %{http_code}\n" -X POST http://127.0.0.1:8015/api/auth/login \
  -H 'Content-Type: application/json' --data-binary @/tmp/sahil_login.json
head -c 240 /tmp/s.out; echo
curl -fsS http://127.0.0.1:8015/mcp-health; echo
docker logs mt_crm_api --tail 15 2>&1 | grep -iE 'DATABASE|FORCE_DOCKER|MCP|Hostinger|mt_crm_mysql|Overriding' || true
