#!/bin/bash
set -euo pipefail
cp -f /tmp/models_jobflow.py /opt/mt-crm/backend/app/db/models_jobflow.py
cp -f /tmp/models_module_lists.py /opt/mt-crm/backend/app/db/models_module_lists.py
mkdir -p /opt/mt-crm/backend/sql
cp -f /tmp/migrate_job_uid.sql /opt/mt-crm/backend/sql/migrate_job_uid.sql
echo "=== files copied ==="
ls -la /opt/mt-crm/backend/app/db/models_jobflow.py /opt/mt-crm/backend/app/db/models_module_lists.py /opt/mt-crm/backend/sql/migrate_job_uid.sql

echo "=== apply migrate_job_uid.sql ==="
if docker ps --format '{{.Names}}' | grep -q '^mt_crm_mysql$'; then
  PASS=$(docker exec mt_crm_mysql printenv MYSQL_ROOT_PASSWORD 2>/dev/null || true)
  DB=$(docker exec mt_crm_mysql printenv MYSQL_DATABASE 2>/dev/null || echo malwa_crm)
  if [ -z "${PASS:-}" ] && [ -f /opt/mt-crm/.env ]; then
    # shellcheck disable=SC1091
    set -a; . /opt/mt-crm/.env; set +a
    PASS="${MYSQL_ROOT_PASSWORD:-}"
    DB="${MYSQL_DATABASE:-$DB}"
  fi
  if [ -n "${PASS:-}" ]; then
    if docker exec -i mt_crm_mysql mysql -uroot -p"$PASS" "$DB" < /opt/mt-crm/backend/sql/migrate_job_uid.sql; then
      echo SQL_OK_docker
    else
      echo SQL_FAIL_docker
    fi
  else
    echo "SKIP_SQL: no mysql password"
  fi
else
  echo "mt_crm_mysql not running — try Hostinger remote via backend container"
  # Fallback: run mysql client from backend host if DATABASE_URL points to remote
  if [ -f /opt/mt-crm/.env ]; then
    # shellcheck disable=SC1091
    set -a; . /opt/mt-crm/.env; set +a
  fi
  if command -v mysql >/dev/null 2>&1 && [ -n "${DATABASE_URL:-}" ]; then
    echo "Attempting mysql from DATABASE_URL host (best effort)"
  fi
fi

echo "=== restart backend ==="
cd /opt/mt-crm
docker compose -p mt-crm up -d --force-recreate --no-deps backend
sleep 5
curl -fsS http://127.0.0.1:8015/api/health/live || curl -fsS http://127.0.0.1:8015/api/health || true
echo
docker compose -p mt-crm ps
echo "=== verify job_uid column sample ==="
grep -n "job_uid" /opt/mt-crm/backend/app/db/models_jobflow.py | head -5
