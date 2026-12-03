"""Idempotent seed: grant dataLock.lockUnlock to Super Admin / Admin / Director roles."""
from datetime import datetime
from uuid import uuid4

from sqlalchemy import text

from app.db.session import SessionLocal

NOW = datetime.utcnow()
NAMES = ("super admin", "admin", "director")

db = SessionLocal()
try:
    roles = db.execute(
        text(
            """
            SELECT id, name FROM crm_roles
            WHERE deleted_at IS NULL
              AND LOWER(TRIM(name)) IN ('super admin', 'admin', 'director')
            """
        )
    ).mappings().all()
    print("ROLES", [dict(r) for r in roles])
    inserted = 0
    for role in roles:
        exists = db.execute(
            text(
                """
                SELECT id FROM crm_permissions
                WHERE deleted_at IS NULL
                  AND roleId=:rid
                  AND resource='dataLock'
                  AND action='lockUnlock'
                LIMIT 1
                """
            ),
            {"rid": role["id"]},
        ).first()
        if exists:
            print("SKIP", role["name"])
            continue
        pid = str(uuid4())
        db.execute(
            text(
                """
                INSERT INTO crm_permissions
                  (id, status, roleId, resource, module, action, page_tab, granted,
                   created_at, updated_at, deleted_at)
                VALUES
                  (:id, 'active', :rid, 'dataLock', 'dataLock', 'lockUnlock', 'lockUnlock', 1,
                   :now, :now, NULL)
                """
            ),
            {"id": pid, "rid": role["id"], "now": NOW},
        )
        inserted += 1
        print("INSERT", role["name"], pid)
    db.commit()
    print("DONE inserted=", inserted)
finally:
    db.close()
