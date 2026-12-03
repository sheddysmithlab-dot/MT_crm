#!/bin/bash
PASS='mtcrm_pass_change_me'
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -e "SHOW COLUMNS FROM crm_estimates;"
echo "===="
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -e "SHOW COLUMNS FROM crm_inspections;"
echo "===="
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -N -e "SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='malwa_crm' AND TABLE_NAME='crm_estimates';"
curl -fsS http://127.0.0.1:8015/api/health/live; echo
