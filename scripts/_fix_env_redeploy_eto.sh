#!/bin/bash
set -euo pipefail
cd /opt/mt-crm

python3 - <<'PY'
from pathlib import Path
p = Path('/opt/mt-crm/.env')
lines = p.read_text(encoding='utf-8').splitlines()
out = []
for line in lines:
    if line.startswith('SEED_ADMIN_NAME=') and not (line.startswith('SEED_ADMIN_NAME="') or line.startswith("SEED_ADMIN_NAME='")):
        val = line.split('=', 1)[1]
        out.append(f'SEED_ADMIN_NAME="{val}"')
    else:
        out.append(line)
p.write_text('\n'.join(out) + '\n', encoding='utf-8')
print('fixed .env quotes')
PY

set -a
# shellcheck disable=SC1091
source .env
set +a
export ETIMEOFFICE_ENABLED=true
export ETIMEOFFICE_CORP_ID=malwatrolley
export ETIMEOFFICE_USERNAME=malwatrolley
export ETIMEOFFICE_PASSWORD='Malwa@822'
export ETIMEOFFICE_AUTO_SYNC=false
export ETIMEOFFICE_SYNC_INTERVAL_MIN=30

# persist button-only default in VPS env + compose
python3 - <<'PY'
import re
from pathlib import Path
for p in (Path('/opt/mt-crm/.env'), Path('/opt/mt-crm/backend/.env')):
    if not p.exists():
        continue
    txt = p.read_text(encoding='utf-8')
    if re.search(r'^ETIMEOFFICE_AUTO_SYNC=', txt, flags=re.M):
        txt = re.sub(r'^ETIMEOFFICE_AUTO_SYNC=.*$', 'ETIMEOFFICE_AUTO_SYNC=false', txt, flags=re.M)
    else:
        txt = txt.rstrip('\n') + '\nETIMEOFFICE_AUTO_SYNC=false\n'
    p.write_text(txt, encoding='utf-8')
    print('env auto_sync=false', p)
c = Path('/opt/mt-crm/docker-compose.yml')
t = c.read_text(encoding='utf-8')
t2 = t.replace('${ETIMEOFFICE_AUTO_SYNC:-true}', '${ETIMEOFFICE_AUTO_SYNC:-false}')
if t2 != t:
    c.write_text(t2, encoding='utf-8'); print('compose default false')
PY
export MTCRM_API_PORT="${MTCRM_API_PORT:-8015}"

echo "=== recreate backend ==="
docker compose -p mt-crm up -d --force-recreate backend

echo "=== wait health ==="
for i in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:8015/api/health/live" >/dev/null 2>&1; then
    echo "HEALTH_OK"
    curl -fsS "http://127.0.0.1:8015/api/health/live"; echo
    break
  fi
  echo "wait $i ..."
  sleep 2
done

echo "=== env check ==="
docker exec mt_crm_api bash -c "tr '\0' '\n' < /proc/1/environ | grep ETIMEOFFICE | sed 's/PASSWORD=.*/PASSWORD=***/'" || true

echo "=== openapi path ==="
curl -fsS "http://127.0.0.1:8015/api/openapi.json" | python3 -c "import sys,json; d=json.load(sys.stdin); print([p for p in d.get('paths',{}) if 'etimeoffice' in p])"

echo "=== logs ==="
docker logs mt_crm_api --tail 80 2>&1 | grep -iE 'etimeoffice|error|traceback|Uvicorn running|Application startup' | tail -40 || true
