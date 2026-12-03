"""Final status: SHANU-pattern audit + key month paid matches."""
from collections import defaultdict
from sqlalchemy import text
from app.db.session import SessionLocal

db = SessionLocal()
try:
    print("VENDORS")
    for r in db.execute(
        text(
            """
            SELECT id, name, opening_balance, current_balance FROM crm_vendors
            WHERE deleted_at IS NULL ORDER BY name
            """
        )
    ).mappings():
        print(f"  {r['name']}|open={r['opening_balance']}|cur={r['current_balance']}")

    print("LABOUR")
    for r in db.execute(
        text(
            """
            SELECT id, name, opening_balance, current_balance FROM crm_labour
            WHERE deleted_at IS NULL ORDER BY name
            """
        )
    ).mappings():
        print(f"  {r['name']}|open={r['opening_balance']}|cur={r['current_balance']}")

    print("MAY PAID (should not be doubled)")
    for table, idcol, name_sql in [
        (
            "crm_vendor_ledger_entries",
            "vendor_id",
            "SELECT id, name FROM crm_vendors",
        ),
    ]:
        names = {x["id"]: x["name"] for x in db.execute(text(name_sql)).mappings()}
        rows = db.execute(
            text(
                f"""
                SELECT {idcol} pid,
                       SUM(COALESCE(credit_amount, credit, 0)) c,
                       SUM(COALESCE(debit_amount, debit, 0)) d
                FROM {table}
                WHERE deleted_at IS NULL
                  AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN '2026-05-01' AND '2026-05-31'
                GROUP BY {idcol}
                """
            )
        ).mappings()
        for r in rows:
            print(f"  {names.get(r['pid'], r['pid'])} work={float(r['c']):.2f} paid={float(r['d']):.2f}")

    print("REF_DUP remaining", db.execute(
        text(
            """
            SELECT COUNT(*) FROM (
              SELECT vendor_id, reference_id
              FROM crm_vendor_ledger_entries
              WHERE deleted_at IS NULL AND reference_id IS NOT NULL AND reference_id<>''
                AND COALESCE(debit_amount,debit,0)>0
                AND LEFT(CAST(entry_date AS CHAR),10) BETWEEN '2026-05-01' AND '2026-10-31'
              GROUP BY vendor_id, reference_id HAVING COUNT(*)>1
            ) t
            """
        )
    ).scalar())

    print("LOCKS", db.execute(
        text("SELECT COUNT(*) FROM crm_account_period_locks WHERE deleted_at IS NULL AND locked=1")
    ).scalar())
finally:
    db.close()
