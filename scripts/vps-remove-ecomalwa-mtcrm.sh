#!/bin/bash
# Remove Workshop CRM proxy from Solar CRM domain — leave ecomalwa Solar untouched.
set -euo pipefail
CF=/docker/shared-edge/Caddyfile
cp -a "$CF" "${CF}.bak-before-remove-mtcrm-$(date +%Y%m%d%H%M)"

python3 - <<'PY'
from pathlib import Path
p = Path("/docker/shared-edge/Caddyfile")
text = p.read_text()
old = """crm.ecomalwa.com {
	handle_path /mt-crm-api/* {
		reverse_proxy 172.17.0.1:8015
	}
	handle {
		reverse_proxy 172.17.0.1:8080
	}
}
"""
new = """crm.ecomalwa.com {
	reverse_proxy 172.17.0.1:8080
}
"""
if old not in text:
    # already cleaned or different formatting
    if "/mt-crm-api" in text:
        raise SystemExit("Caddyfile has mt-crm-api but unexpected format — abort")
    print("Already clean (no mt-crm-api handle)")
else:
    p.write_text(text.replace(old, new, 1))
    print("Removed mt-crm-api from crm.ecomalwa.com")
PY

cd /docker/shared-edge
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile 2>/dev/null \
  || docker compose restart caddy
echo "Caddy reloaded"
grep -n 'ecomalwa\|malwatrolley\|mt-crm' "$CF" | head -40
