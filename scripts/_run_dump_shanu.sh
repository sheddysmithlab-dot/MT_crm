#!/bin/bash
set -euo pipefail
docker cp /tmp/_dump_shanu_live.py mt_crm_api:/tmp/_dump_shanu_live.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_dump_shanu_live.py
