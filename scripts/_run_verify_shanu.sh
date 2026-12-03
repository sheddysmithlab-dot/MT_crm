#!/bin/bash
set -euo pipefail
docker cp /tmp/_verify_shanu_pdf.py mt_crm_api:/tmp/_verify_shanu_pdf.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_verify_shanu_pdf.py
