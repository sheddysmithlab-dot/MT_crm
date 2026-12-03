# Malwa CRM — Remote MCP for Gemini (server-to-server)

MCP **VPS pe** chalta hai (Docker FastAPI container) — PC / cloudflared tunnel zaroori nahi.

## Production URL (Gemini Connectors)

```
https://crmws.malwatrolley.com/mcp
```

## Tools

### Read
| Tool | Purpose |
|------|---------|
| `list_data_review` | WhatsApp Data inbox |
| `get_capture` | One capture |
| `summarize_inbox` | Digest |
| `search_customers` | Customer master (profile only) |
| `get_customer_ledger` | Hisab — ledger + balance |
| `search_jobs` | Jobs + sell challans |
| `list_crm_resources` | All writable/readable store names |
| `search_crm` | Search any resource |
| `get_crm_record` | Get one row by id |

### Write / insert
| Tool | Purpose |
|------|---------|
| `create_crm_record` | **INSERT** any writable CRM resource (`payload_json`) |
| `update_crm_record` | **UPDATE** row by id |
| `delete_crm_record` | Soft-delete row |
| `create_customer` | Shortcut → `customers` |
| `create_customer_ledger_entry` | Shortcut → ledger debit/credit |

Blocked for MCP writes: `users`, `profiles`, `roles`, `permissions`, sync/system stores.

## Env

| Var | Default | Meaning |
|-----|---------|---------|
| `MCP_ALLOW_UNAUTHENTICATED` | `1` | Gemini web Connectors (initial; UI can override) |
| `MCP_ALLOW_WRITES` | `1` | Enable create/update/delete tools |
| `MCP_ENABLED` | `1` | Master MCP on/off seed |
| `MCP_RUNTIME_FILE` | `/tmp/malwa_mcp_runtime.json` | Runtime gate persistence |
| `MCP_STREAM_PATH` | `/` | Mounted under `/mcp` |
| `CRM_API_BASE` | `http://127.0.0.1:8000` | Fallback if ASGI bind missing |

## Developer Mode (CRM UI)

Settings → **Gemini MCP** (Developer Mode ON):

- Allow / disable MCP master
- Allow / disable Gemini unauthenticated Connectors
- Allow / disable MCP writes
- Pause / Resume / Revoke MCP service JWT
- MCP JWT has **no clock expiry** — only Pause / Revoke from this UI kills it

API: `GET/PATCH /api/mcp-admin/*` (Super Admin / Director).

## Example write (Gemini)

```text
create_customer payload_json=
{"name":"Test Party","phone":"9999999999","type":"customer","status":"active"}
```

```text
create_crm_record resource=vouchers payload_json=
{"voucher_no":"V-1","voucher_type":"payment","payee_name":"…","amount":1000}
```

## Deploy

```bash
docker compose -p mt-crm up -d --force-recreate backend
curl -fsS https://crmws.malwatrolley.com/mcp-health
```
