#!/bin/bash
set -euo pipefail
echo "=== admin login ==="
curl -sS -o /tmp/a.json -w "HTTP %{http_code}\n" -X POST http://127.0.0.1:8015/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@malwatrolley.com","password":"Malwa#822"}'
head -c 250 /tmp/a.json; echo
echo "=== admin 8224 ==="
curl -sS -o /tmp/a2.json -w "HTTP %{http_code}\n" -X POST http://127.0.0.1:8015/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@malwatrolley.com","password":"Malwa#8224"}'
head -c 250 /tmp/a2.json; echo
echo "=== sahil ==="
curl -sS -o /tmp/s.json -w "HTTP %{http_code}\n" -X POST http://127.0.0.1:8015/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"sahil.malwatrolley@gmail.com","password":"Sahil123"}'
head -c 250 /tmp/s.json; echo
echo "=== inside container curl sahil ==="
docker exec mt_crm_api curl -sS -o /tmp/s2.json -w "HTTP %{http_code}\n" -X POST http://127.0.0.1:8000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"sahil.malwatrolley@gmail.com","password":"Sahil123"}'
docker exec mt_crm_api head -c 250 /tmp/s2.json; echo
echo "=== openapi login? ==="
docker exec mt_crm_api curl -sS http://127.0.0.1:8000/api/openapi.json | python3 -c "import sys,json; d=json.load(sys.stdin); print([p for p in d.get('paths',{}) if 'login' in p])"
