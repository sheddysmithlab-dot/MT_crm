#!/bin/bash
set -e
mkdir -p /opt/mt-crm/backend/sql /opt/mt-crm/backend/scripts /opt/mt-crm/backend/app/db
cp -f /tmp/mt-schema/malwa_crm_full_schema.sql /opt/mt-crm/backend/sql/
cp -f /tmp/mt-schema/malwa_crm_Data_base.sql /opt/mt-crm/backend/sql/
cp -f /tmp/mt-schema/apply_full_schema.py /opt/mt-crm/backend/scripts/
cp -f /tmp/mt-schema/schema_bind.py /opt/mt-crm/backend/app/db/
cp -f /tmp/mt-schema/registry.py /opt/mt-crm/backend/app/db/
cp -f /tmp/mt-schema/architecture_registry.py /opt/mt-crm/backend/app/db/
cp -f /tmp/mt-schema/main.py /opt/mt-crm/backend/app/
cp -f /tmp/mt-schema/docker-entrypoint.sh /opt/mt-crm/backend/
chmod +x /opt/mt-crm/backend/docker-entrypoint.sh
# Fix settings appendix if broken backticks from Windows
cd /opt/mt-crm
sed -i 's/fresh-20260722-lists/fresh-20260722-fullschema/g' docker-compose.yml
sed -i 's/fresh-20260722-cols/fresh-20260722-fullschema/g' docker-compose.yml
sed -i 's/fresh-20260722-alias/fresh-20260722-fullschema/g' docker-compose.yml
docker compose -p mt-crm build backend
docker compose -p mt-crm up -d backend
sleep 15
docker logs mt_crm_api 2>&1 | grep -E 'schema|adopt|ADDED|Seeded|alive|error|FAIL' | tail -40
curl -fsS http://127.0.0.1:8015/api/health/live; echo
docker exec mt_crm_mysql mysql -umtcrm --password=mtcrm_pass_change_me malwa_crm -N -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='malwa_crm' AND TABLE_NAME LIKE 'crm_%';"
