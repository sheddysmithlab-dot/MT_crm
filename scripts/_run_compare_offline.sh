#!/bin/bash
set -euo pipefail
docker cp /tmp/_compare_offline_vs_live.py mt_crm_api:/tmp/_compare_offline_vs_live.py
rm -rf /tmp/offline_crm_docker
mkdir -p /tmp/offline_crm_docker/vendors /tmp/offline_crm_docker/labour
cp -a /tmp/offline_crm/vendors/. /tmp/offline_crm_docker/vendors/
cp -a /tmp/offline_crm/labour/. /tmp/offline_crm_docker/labour/
docker cp /tmp/offline_crm_docker mt_crm_api:/tmp/offline_crm
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_compare_offline_vs_live.py
