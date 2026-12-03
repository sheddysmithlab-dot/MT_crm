#!/bin/bash
set -euo pipefail
docker cp /tmp/_analyze_shanu_vs_pdf.py mt_crm_api:/tmp/_analyze_shanu_vs_pdf.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_analyze_shanu_vs_pdf.py
