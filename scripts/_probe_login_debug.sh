#!/bin/bash
set -euo pipefail
for i in $(seq 1 20); do
  curl -fsS http://127.0.0.1:8015/api/health/live >/dev/null 2>&1 && break
  sleep 2
done
echo '{"email":"sahil.malwatrolley@gmail.com","password":"Sahil123"}' >/tmp/sahil_login.json
echo '{"email":"admin@malwatrolley.com","password":"Malwa#822"}' >/tmp/admin_login.json

echo "=== login-debug sahil ==="
curl -sS -X POST http://127.0.0.1:8015/api/auth/login-debug \
  -H 'Content-Type: application/json' --data-binary @/tmp/sahil_login.json
echo
echo "=== login sahil ==="
curl -sS -o /tmp/s.out -w "HTTP %{http_code}\n" -X POST http://127.0.0.1:8015/api/auth/login \
  -H 'Content-Type: application/json' --data-binary @/tmp/sahil_login.json
head -c 300 /tmp/s.out; echo
echo "=== login admin ==="
curl -sS -o /tmp/a.out -w "HTTP %{http_code}\n" -X POST http://127.0.0.1:8015/api/auth/login \
  -H 'Content-Type: application/json' --data-binary @/tmp/admin_login.json
head -c 200 /tmp/a.out; echo
