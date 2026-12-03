#!/bin/sh
set -e

echo "[mt-crm] starting Malwa CRM API..."
mkdir -p /app/uploads/file_vault /app/uploads/wa_media /app/uploads/branding

MYSQL_PASS="${MYSQL_PASSWORD:-mtcrm_pass_change_me}"
DOCKER_MYSQL_URL="mysql+pymysql://mtcrm:${MYSQL_PASS}@mt_crm_mysql:3306/malwa_crm?charset=utf8mb4"

case "${DATABASE_URL:-}" in
  *host.docker.internal*|*127.0.0.1*|*localhost*|"")
    echo "[mt-crm] Overriding DATABASE_URL → Docker service mt_crm_mysql"
    export DATABASE_URL="$DOCKER_MYSQL_URL"
    ;;
esac

# Default 0: production uses Hostinger MySQL (crm_users / Sahil etc).
# Only set FORCE_DOCKER_MYSQL=1 for local/dev docker MySQL.
if [ "${FORCE_DOCKER_MYSQL:-0}" = "1" ]; then
  echo "[mt-crm] FORCE_DOCKER_MYSQL=1 — using mt_crm_mysql"
  export DATABASE_URL="$DOCKER_MYSQL_URL"
else
  echo "[mt-crm] FORCE_DOCKER_MYSQL=0 — keeping DATABASE_URL (Hostinger/prod)"
fi

echo "[mt-crm] DATABASE_URL host hint: $(echo "$DATABASE_URL" | sed -E 's#.*@([^:/]+).*#\1#')"

i=0
while [ "$i" -lt 30 ]; do
  if python - <<'PY'
import os, sys
from urllib.parse import urlparse, unquote
try:
    import pymysql
    u = urlparse(os.environ["DATABASE_URL"].replace("mysql+pymysql://", "mysql://", 1))
    pymysql.connect(
        host=u.hostname,
        port=u.port or 3306,
        user=unquote(u.username or ""),
        password=unquote(u.password or ""),
        database=unquote((u.path or "/").lstrip("/") or "") or None,
        connect_timeout=3,
    ).close()
    sys.exit(0)
except Exception as e:
    print("[mt-crm] waiting for MySQL:", e)
    sys.exit(1)
PY
  then
    echo "[mt-crm] MySQL is reachable"
    break
  fi
  i=$((i + 1))
  sleep 3
done

# 1) Apply FULL schema (source of truth) — CREATE IF NOT EXISTS
python - <<'PY' || echo "[mt-crm] apply_full_schema skipped/failed — API will still start"
from scripts.apply_full_schema import main as apply_schema
try:
    apply_schema()
except Exception as e:
    print("[mt-crm] apply_full_schema error:", e)
PY

# 1b) ADD any missing columns onto older tables (match full schema)
python - <<'PY' || echo "[mt-crm] sync_schema_columns skipped/failed"
from scripts.sync_schema_columns import main as sync_cols
try:
    sync_cols()
except Exception as e:
    print("[mt-crm] sync_schema_columns error:", e)
PY

# 2) Bind API resource models to reflected tables (same columns as SQL file)
python - <<'PY' || echo "[mt-crm] schema bind skipped/failed"
from app.db.registry import adopt_full_schema_models
try:
    n = adopt_full_schema_models()
    print(f"[mt-crm] adopted {n} schema-bound models")
except Exception as e:
    print("[mt-crm] adopt_full_schema_models error:", e)
PY

# 3) Seed Super Admin (idempotent)
python - <<'PY' || echo "[mt-crm] seed_admin skipped/failed — API will still start"
from scripts.seed_admin import main
try:
    main()
except Exception as e:
    print("[mt-crm] seed_admin error:", e)
PY

# Caddy sits on docker bridge — must trust X-Forwarded-Proto or HTTPS clients
# get Location: http://… redirects (Gemini rejects /mcp as invalid MCP).
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1 \
  --proxy-headers --forwarded-allow-ips='*'
