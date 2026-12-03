# Live sync — WebSocket (bypass PHP bridge)

REST stays on Hostinger:

- `https://crm.malwatrolley.com/api` → `api-bridge.php` → VPS `:8015`

WebSocket cannot go through PHP. Use a TLS host on the VPS:

- `wss://crmws.malwatrolley.com/api/ws?token=<JWT>`

## One-time VPS setup

1. DNS: `crmws.malwatrolley.com` A → `200.97.171.119` (Hostinger DNS zone).
2. On VPS:
   ```bash
   python scripts/enable-caddy-crmws.py   # or patch-caddy-crmws.py
   docker restart shared-edge
   ```
   Upstream must be `172.20.0.1:8015` (shared-edge bridge), not `172.17.0.1`.
3. Frontend env (`.env.production`):
   ```
   VITE_WS_URL=wss://crmws.malwatrolley.com/api/ws
   ```
4. Redeploy API (includes `/api/ws`) + frontend FTP build.

## Local dev

```
VITE_WS_URL=ws://127.0.0.1:8000/api/ws
```

(or omit — client falls back to same-origin `ws(s)://host/api/ws` when possible)
