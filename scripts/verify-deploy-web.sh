#!/bin/bash
echo "=== web ==="
ls -la /var/www/mt-crm-web/ | head -20
echo "=== assets ==="
ls /var/www/mt-crm-web/assets/ | head -10
echo "=== index refs ==="
grep -E 'assets/' /var/www/mt-crm-web/index.html
echo "=== api ==="
curl -fsS http://127.0.0.1:8015/api/health/live; echo
