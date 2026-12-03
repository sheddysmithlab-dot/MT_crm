#!/bin/bash
set -euo pipefail
sleep 8
echo "=== health ==="
curl -fsS http://127.0.0.1:8015/api/health/live
echo
for r in estimates inspections jobsheets sell_challans invoices; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:8015/api/resources/${r}?skip=0&limit=1" || echo ERR)
  echo "$r:$code"
done

python3 - <<'PY'
import subprocess, urllib.parse, json
url = subprocess.check_output(["docker","exec","mt_crm_api","printenv","DATABASE_URL"], text=True).strip()
u = url.split("://",1)[-1]
cred, rest = u.split("@",1)
user, password = cred.split(":",1)
hostport, dbpart = rest.split("/",1)
db = dbpart.split("?",1)[0]
host, port = (hostport.split(":",1)+["3306"])[:2]
password = urllib.parse.unquote(password)
user = urllib.parse.unquote(user)
ids = [
  "19134343-2999-420a-9d30-f77a781fcdf0",
  "ae4611b5-09da-4c67-bfb8-e540bfc92e95",
  "d778334e-280c-4da9-bb2b-751971bc4495",
  "763ceea3-a3bb-4fb5-a72b-ae116934155b",
]
id_list = ",".join([f"'{i}'" for i in ids])
sql = f"""
UPDATE crm_bug_reports
SET status='resolved', updated_at=UTC_TIMESTAMP(),
    data_json = JSON_SET(COALESCE(data_json, JSON_OBJECT()), '$.status', 'resolved')
WHERE id IN ({id_list});
SELECT id, status, JSON_UNQUOTE(JSON_EXTRACT(data_json,'$.title')) AS title,
       JSON_UNQUOTE(JSON_EXTRACT(data_json,'$.status')) AS dj_status
FROM crm_bug_reports WHERE id IN ({id_list});
"""
open("/tmp/_resolve_bugs.sql","w").write(sql)
cmd = ["mysql", f"-h{host}", f"-P{port}", f"-u{user}", f"-p{password}", db]
subprocess.check_call(cmd + ["-e", open("/tmp/_resolve_bugs.sql").read()])
print("BUGS_RESOLVED")
PY
