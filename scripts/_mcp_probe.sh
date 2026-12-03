#!/bin/bash
set -euo pipefail

BODY='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"probe","version":"1.0"}}}'
echo "$BODY" >/tmp/mcp_init.json

probe() {
  local url="$1"
  echo "=== POST $url ==="
  code=$(curl -sS -o /tmp/mcp_out.txt -w "%{http_code}" -X POST "$url" \
    -H "Accept: application/json, text/event-stream" \
    -H "Content-Type: application/json" \
    -H "MCP-Protocol-Version: 2024-11-05" \
    --data-binary @/tmp/mcp_init.json || true)
  echo "HTTP $code"
  echo "headers redirect check:"
  curl -sS -D - -o /dev/null -X POST "$url" \
    -H "Accept: application/json, text/event-stream" \
    -H "Content-Type: application/json" \
    --data-binary @/tmp/mcp_init.json 2>&1 | head -20
  echo "body:"
  head -c 900 /tmp/mcp_out.txt
  echo
}

for i in $(seq 1 25); do
  if curl -fsS http://127.0.0.1:8015/api/health/live >/dev/null 2>&1; then break; fi
  sleep 2
done

curl -fsS http://127.0.0.1:8015/mcp-health; echo
probe "http://127.0.0.1:8015/mcp"
probe "http://127.0.0.1:8015/mcp/"
probe "https://crmws.malwatrolley.com/mcp"
docker logs mt_crm_api --tail 30 2>&1 | grep -iE "MCP|mounted|Error in message|/mcp" || true
