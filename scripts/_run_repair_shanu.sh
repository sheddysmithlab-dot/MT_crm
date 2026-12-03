#!/bin/bash
set -euo pipefail
docker cp /tmp/_repair_shanu_from_pdf.py mt_crm_api:/tmp/_repair_shanu_from_pdf.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_repair_shanu_from_pdf.py "$@"
