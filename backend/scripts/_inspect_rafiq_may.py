"""Inspect RAFIQ May 4/7/19/30 debit rows live vs offline."""
import json
from pathlib import Path
from sqlalchemy import text
from app.db.session import SessionLocal

OFF = Path("/tmp/offline_crm/labour/labour_ledger_entries.json")
LID = "d17441e2-b887-4dee-9826-afabb83509e4"
DATES = {"2026-05-04", "2026-05-07", "2026-05-19", "2026-05-30"}
rows = [r for r in json.loads(OFF.read_text(encoding="utf-8")) if r.get("labour_id") == LID and str(r.get("entry_date"))[:10] in DATES]
print("OFFLINE")
for r in sorted(rows, key=lambda x: str(x.get("entry_date"))):
    print(str(r.get("entry_date"))[:10], r.get("entry_type"), r.get("debit_amount"), r.get("credit_amount"), r.get("id"), (r.get("particulars") or "")[:50])

db = SessionLocal()
try:
    live = db.execute(
        text(
            """
            SELECT id, LEFT(CAST(entry_date AS CHAR),10) d, entry_type,
                   COALESCE(debit_amount,debit,0) dr, COALESCE(credit_amount,credit,0) cr,
                   deleted_at, particulars
            FROM crm_labour_ledger_entries
            WHERE labour_id=:id AND LEFT(CAST(entry_date AS CHAR),10) IN :ds
            ORDER BY d, deleted_at IS NOT NULL, id
            """
        ),
        {"id": LID, "ds": tuple(DATES)},
    ).mappings().all()
    print("LIVE")
    for r in live:
        print(r["d"], r["entry_type"], float(r["dr"]), float(r["cr"]), "DEL" if r["deleted_at"] else "LIVE", r["id"], (r["particulars"] or "")[:50])
finally:
    db.close()
