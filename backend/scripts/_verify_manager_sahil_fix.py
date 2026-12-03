from sqlalchemy import text
from app.db.session import SessionLocal

db = SessionLocal()
try:
    sahil = db.execute(
        text(
            "SELECT id, name, role, roleId, permissions FROM crm_profiles WHERE id=:id"
        ),
        {"id": "8b67a706-40d6-4906-9485-e0474788bdf0"},
    ).mappings().first()
    print("SAHIL", dict(sahil) if sahil else None)
    if sahil and sahil.get("permissions"):
        import json

        perms = sahil["permissions"]
        if isinstance(perms, str):
            perms = json.loads(perms)
        print("PERM_COUNT", len(perms), "HAS_LOCK", "DATA_LOCK_LOCKUNLOCK" in perms)

    roles = db.execute(
        text(
            """
            SELECT id, name, deleted_at, status FROM crm_roles
            WHERE id IN ('manager','role_1784815151373')
               OR LOWER(name) LIKE '%manager%'
            """
        )
    ).mappings().all()
    print("ROLES", [dict(r) for r in roles])

    n = db.execute(
        text(
            "SELECT COUNT(*) c FROM crm_permissions WHERE roleId='manager' AND deleted_at IS NULL"
        )
    ).scalar()
    print("MANAGER_PERMS", n)
    lock = db.execute(
        text(
            """
            SELECT resource, action FROM crm_permissions
            WHERE roleId='manager' AND deleted_at IS NULL AND resource='dataLock'
            """
        )
    ).mappings().all()
    print("LOCK_ROWS", [dict(r) for r in lock])
finally:
    db.close()
