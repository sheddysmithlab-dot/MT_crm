#!/bin/bash
PASS='mtcrm_pass_change_me'
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -e "
SELECT TABLE_NAME, TABLE_ROWS FROM information_schema.TABLES
WHERE TABLE_SCHEMA='malwa_crm' AND TABLE_NAME LIKE 'crm_%'
ORDER BY TABLE_NAME;
"
echo "==== sample estimate ===="
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -e "
SELECT id, estimate_no, party_name, partyName, vehicle_no, total_amount,
  LEFT(CAST(data_json AS CHAR), 200) AS dj
FROM crm_estimates LIMIT 3;
"
echo "==== sample inspection ===="
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -e "
SELECT id, party_name, partyName, vehicle_no,
  LEFT(CAST(data_json AS CHAR), 200) AS dj
FROM crm_inspections LIMIT 3;
"
echo "==== column counts ===="
docker exec mt_crm_mysql mysql -umtcrm --password="$PASS" malwa_crm -N -e "
SELECT TABLE_NAME, COUNT(*) AS cols
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='malwa_crm' AND TABLE_NAME LIKE 'crm_%'
GROUP BY TABLE_NAME
HAVING cols <= 8
ORDER BY cols, TABLE_NAME;
"
