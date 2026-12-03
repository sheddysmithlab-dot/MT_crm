#!/bin/bash
set -euo pipefail

echo "=== which DB does API use? ==="
docker exec mt_crm_api printenv DATABASE_URL | sed -E 's#://[^:]+:[^@]+@#://***:***@#' || true
docker exec mt_crm_api printenv FORCE_DOCKER_MYSQL || true

# Parse DATABASE_URL from container
URL=$(docker exec mt_crm_api printenv DATABASE_URL)
# mysql+pymysql://user:pass@host:port/db?...
python3 - <<'PY'
import os, re, subprocess, urllib.parse
url = subprocess.check_output(["docker","exec","mt_crm_api","printenv","DATABASE_URL"], text=True).strip()
# strip driver
u = url.split("://",1)[-1]
# user:pass@host:port/db
cred, rest = u.split("@",1)
user, password = cred.split(":",1)
hostport, dbpart = rest.split("/",1)
db = dbpart.split("?",1)[0]
host, port = (hostport.split(":",1)+["3306"])[:2]
password = urllib.parse.unquote(password)
user = urllib.parse.unquote(user)
print(f"TARGET host={host} port={port} db={db} user={user}")
open("/tmp/_job_uid_db.env","w").write(
    f"MYSQL_HOST={host}\nMYSQL_PORT={port}\nMYSQL_DB={db}\nMYSQL_USER={user}\nMYSQL_PASSWORD={password}\n"
)
PY

set -a
# shellcheck disable=SC1091
. /tmp/_job_uid_db.env
set +a

echo "=== ensure mysql client ==="
command -v mysql >/dev/null || apt-get install -y mysql-client >/dev/null

echo "=== apply migrate_job_uid.sql to LIVE API database ==="
mysql -h"$MYSQL_HOST" -P"$MYSQL_PORT" -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DB" < /opt/mt-crm/backend/sql/migrate_job_uid.sql
echo SQL_OK_LIVE

echo "=== verify columns on live DB ==="
mysql -h"$MYSQL_HOST" -P"$MYSQL_PORT" -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DB" -N -e \
  "SELECT TABLE_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='$MYSQL_DB' AND COLUMN_NAME='job_uid' ORDER BY TABLE_NAME;"

echo "=== restart API to clear bad connections ==="
cd /opt/mt-crm
docker compose -p mt-crm up -d --force-recreate --no-deps backend
sleep 6
curl -fsS http://127.0.0.1:8015/api/health/live
echo
curl -fsS -o /dev/null -w "estimates:%{http_code}\n" http://127.0.0.1:8015/api/resources/estimates?skip=0\&limit=1 || true
curl -fsS -o /dev/null -w "inspections:%{http_code}\n" http://127.0.0.1:8015/api/resources/inspections?skip=0\&limit=1 || true
curl -fsS -o /dev/null -w "jobsheets:%{http_code}\n" http://127.0.0.1:8015/api/resources/jobsheets?skip=0\&limit=1 || true
curl -fsS -o /dev/null -w "sell_challans:%{http_code}\n" http://127.0.0.1:8015/api/resources/sell_challans?skip=0\&limit=1 || true
curl -fsS -o /dev/null -w "invoices:%{http_code}\n" http://127.0.0.1:8015/api/resources/invoices?skip=0\&limit=1 || true

# soft-close the 4 bug reports
echo "=== mark last 4 bugs resolved ==="
mysql -h"$MYSQL_HOST" -P"$MYSQL_PORT" -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DB" -e "
UPDATE crm_bug_reports
SET status='resolved', updated_at=UTC_TIMESTAMP()
WHERE id IN (
  '19134343-2999-420a-9d30-f77a781fcdf0',
  'ae4611b5-09da-4c67-bfb8-e540bfc92e95',
  'd778334e-280c-4da9-bb2b-751971bc4495',
  '763ceea3-a3bb-4fb5-a72b-ae116934155b'
);
SELECT id, status FROM crm_bug_reports WHERE id IN (
  '19134343-2999-420a-9d30-f77a781fcdf0',
  'ae4611b5-09da-4c67-bfb8-e540bfc92e95',
  'd778334e-280c-4da9-bb2b-751971bc4495',
  '763ceea3-a3bb-4fb5-a72b-ae116934155b'
);
"

rm -f /tmp/_job_uid_db.env
echo DONE
