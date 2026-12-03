#!/bin/bash
set -euo pipefail
docker cp /tmp/_merge_manager_sahil_into_manager.py mt_crm_api:/tmp/_merge_manager_sahil_into_manager.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_merge_manager_sahil_into_manager.py
