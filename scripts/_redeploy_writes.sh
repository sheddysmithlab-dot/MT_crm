#!/bin/bash
set -euo pipefail
cd /opt/mt-crm
get_env() {
  local key="$1" file="$2"
  grep -E "^${key}=" "$file" 2>/dev/null | tail -1 | cut -d= -f2- | sed -e 's/\r$//' -e 's/^"//' -e 's/"$//'
}
DATABASE_URL="$(get_env DATABASE_URL .env)"
JWT_SECRET="$(get_env JWT_SECRET .env)"
JWT_SECRET="${JWT_SECRET:-mtcrm-prod-secret-$(hostname)-2026}"
export DATABASE_URL FORCE_DOCKER_MYSQL=0 JWT_SECRET
export MCP_ALLOW_WRITES=1 MCP_ALLOW_UNAUTHENTICATED=1
export MCP_STREAM_PATH=/ CRM_API_BASE=http://127.0.0.1:8000
export MTCRM_API_PORT=8015
echo "DB host: $(echo "$DATABASE_URL" | sed -E 's#.*@([^/]+)/.*#\1#')"
docker compose -p mt-crm up -d --force-recreate backend
for i in $(seq 1 30); do
  curl -fsS http://127.0.0.1:8015/api/health/live >/dev/null 2>&1 && break
  sleep 2
done
docker exec mt_crm_api bash -c "tr '\0' '\n' < /proc/1/environ | grep -E 'FORCE_DOCKER|DATABASE_URL|MCP_ALLOW'" | sed -E 's#://[^:]+:[^@]+@#://***:***@#'
docker cp /tmp/_verify_mcp_writes.py mt_crm_api:/tmp/_verify_mcp_writes.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_verify_mcp_writes.py
curl -fsS http://127.0.0.1:8015/mcp-health; echo
