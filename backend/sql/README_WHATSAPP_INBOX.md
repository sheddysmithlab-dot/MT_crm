# WhatsApp Inbox + AI — database

Full schema: [`whatsapp_inbox_full_schema.sql`](./whatsapp_inbox_full_schema.sql)

Extends existing lead-capture tables (`wa_capture_tokens`, `wa_captures`) for:

- Settings → **Connect with AI**
- Community **group → module** map
- Media (image / voice / pdf)
- AI OCR / STT / extracted JSON
- Editable line items (Rate)
- Submit **New Entry** / **Add-on** audit

## Apply (Hostinger MySQL)

```bash
mysql -h HOST -u USER -p DBNAME < backend/sql/whatsapp_inbox_full_schema.sql
```

Or phpMyAdmin → SQL tab.

**Note:** `ALTER TABLE … ADD COLUMN` fails if the column already exists.  
Safer: run [`scripts/migrate_whatsapp_inbox.py`](../scripts/migrate_whatsapp_inbox.py) which checks `INFORMATION_SCHEMA` before each add.

## Tables

| Table | Purpose |
|-------|---------|
| `wa_ai_settings` | Provider, model, encrypted API key, vision/STT flags |
| `wa_group_module_map` | WhatsApp group name → `jobs` / `accounts` / … |
| `wa_captures` | Extended capture + AI + routing columns |
| `wa_capture_media` | Uploaded media files |
| `wa_capture_items` | Review popup line items (qty × rate) |
| `wa_capture_submissions` | Approve audit (new / addon) |
| `wa_analysis_jobs` | Async AI worker queue |

## Status flow

```
extension POST → received (status=pending, analysis_status=queued)
       → worker OCR/STT/classify → analysis_status=ready, status=pending_review
       → CRM WhatsApp Data tab list (filter target_module)
       → user edit + Submit → wa_capture_submissions + status=approved
```

## API prefix

`/api/integrations/whatsapp-web/` (existing) + inbox endpoints in same router / `whatsapp_inbox` routes.

Do **not** use `crm_` prefix — these stay off the generic `/resources` reflector.
