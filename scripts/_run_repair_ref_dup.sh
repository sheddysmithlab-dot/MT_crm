#!/bin/bash
set -euo pipefail
docker cp /tmp/_repair_vendor_ref_dup_payments.py mt_crm_api:/tmp/_repair_vendor_ref_dup_payments.py
docker exec -e PYTHONPATH=/app -w /app mt_crm_api python /tmp/_repair_vendor_ref_dup_payments.py "$@"
