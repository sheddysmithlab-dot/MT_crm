#!/bin/bash
set -euo pipefail
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8015/api/health/live >/dev/null 2>&1; then break; fi
  sleep 2
done
echo "=== sahil login ==="
curl -sS -o /tmp/login.json -w "HTTP %{http_code}\n" -X POST http://127.0.0.1:8015/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"sahil.malwatrolley@gmail.com","password":"Sahil123"}'
head -c 220 /tmp/login.json; echo
echo "=== mcp health ==="
curl -fsS http://127.0.0.1:8015/mcp-health; echo
echo "=== tool via python (ASGI) ==="
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python - <<'PY'
from mcp_server.crm_client import list_inbox, _asgi_app, CrmClientError
print("asgi bound:", _asgi_app is not None)
try:
    data = list_inbox(limit=3)
    print("list_inbox ok keys:", list(data.keys()) if isinstance(data, dict) else type(data))
    print("sample:", str(data)[:300])
except CrmClientError as e:
    print("CrmClientError:", e)
except Exception as e:
    print("ERR", type(e), e)
PY
docker logs mt_crm_api --tail 20 2>&1 | grep -iE 'MCP|ASGI|login fail|Error' || true
