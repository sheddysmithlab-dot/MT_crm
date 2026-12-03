#!/bin/bash
set -euo pipefail
LOGIN=$(curl -fsS -X POST http://127.0.0.1:8015/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@malwatrolley.com","password":"Malwa#8224"}')
TOKEN=$(python3 -c 'import json,sys; d=json.loads(sys.argv[1]); print(d.get("access_token") or d.get("token") or d.get("data",{}).get("access_token") or "")' "$LOGIN")
echo "TOKEN_LEN=${#TOKEN}"
if [ -z "$TOKEN" ]; then
  echo "LOGIN_FAIL"
  echo "$LOGIN" | head -c 300
  exit 1
fi
for r in estimates inspections jobsheets sell_challans invoices; do
  code=$(curl -s -o /tmp/r.json -w '%{http_code}' \
    -H "Authorization: Bearer $TOKEN" \
    "http://127.0.0.1:8015/api/resources/${r}?skip=0&limit=1")
  echo "${r}:${code}"
  head -c 160 /tmp/r.json; echo
done
