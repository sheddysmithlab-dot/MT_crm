"""List latest CRM bug_reports for triage."""
from __future__ import annotations

import json
from sqlalchemy import text
from app.db.session import SessionLocal

db = SessionLocal()
try:
    cols = db.execute(text("SHOW COLUMNS FROM crm_bug_reports")).mappings().all()
    print("COLUMNS", [c["Field"] for c in cols])
    rows = db.execute(
        text(
            """
            SELECT *
            FROM crm_bug_reports
            WHERE deleted_at IS NULL
            ORDER BY COALESCE(created_at, updated_at) DESC
            LIMIT 5
            """
        )
    ).mappings().all()
    print("COUNT", len(rows))
    for i, r in enumerate(rows, 1):
        d = dict(r)
        for k, v in list(d.items()):
            if k in ("screenshot",) or (isinstance(v, str) and len(v) > 1200):
                d[k] = (str(v)[:400] + "…[truncated]") if v else v
            elif isinstance(v, (dict, list)):
                s = json.dumps(v, default=str)
                if len(s) > 800:
                    d[k] = s[:800] + "…[truncated]"
        print(f"\n=== BUG #{i} ===")
        print(json.dumps(d, default=str, indent=2, ensure_ascii=False))
finally:
    db.close()
